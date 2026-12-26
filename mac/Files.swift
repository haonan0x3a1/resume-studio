import CryptoKit
import Foundation
import ImageIO
import UniformTypeIdentifiers
import zlib

let MB = 1_048_576
let archiveLimit = 250 * MB
let libraryLimit = 60 * MB
let fm = FileManager.default

struct Problem: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}

func readFile(_ url: URL, limit: Int) throws -> Data {
  // URL.resourceValues can cache the size of the *previous* inode after
  // an atomic replacement. Bound reads using the open file descriptor.
  let handle = try FileHandle(forReadingFrom: url)
  defer { try? handle.close() }
  var info = stat()
  guard fstat(handle.fileDescriptor, &info) == 0,
    (info.st_mode & S_IFMT) == S_IFREG, info.st_size >= 0, info.st_size <= limit
  else {
    throw Problem("文件不可读或超过 \(limit / MB) MB 上限。")
  }
  let count = Int(info.st_size)
  var data = Data()
  while data.count <= count,
    let chunk = try handle.read(upToCount: min(MB, count + 1 - data.count)), !chunk.isEmpty
  {
    data.append(chunk)
  }
  guard data.count == count else { throw Problem("读取时文件已更改，请重试。") }
  return data
}

// Keep the old file until all bytes have reached disk. A sibling temporary
// file ensures rename is atomic and never follows a symlink at the destination.
func atomic(_ bytes: Data, to url: URL) throws {
  let temp = url.deletingLastPathComponent().appendingPathComponent(".write-" + UUID().uuidString)
  let fd = open(temp.path, O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0o600)
  guard fd >= 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
  let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
  defer { try? fm.removeItem(at: temp) }
  try handle.write(contentsOf: bytes)
  try handle.synchronize()
  try handle.close()
  guard rename(temp.path, url.path) == 0 else {
    throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
  }
}

func digest(_ data: Data) -> String {
  SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
}

enum Attachment: String {
  case jpeg = "image/jpeg"
  case png = "image/png"
  case pdf = "application/pdf"

  init(_ data: Data) throws {
    if data.starts(with: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) {
      self = .png
    } else if data.starts(with: [0xff, 0xd8, 0xff]) {
      self = .jpeg
    } else if data.starts(with: "%PDF-".utf8) {
      self = .pdf
    } else {
      throw Problem("附件不是受支持的 PNG、JPEG 或 PDF。")
    }
  }

  static func image(_ data: Data) throws -> String {
    let kind = try Attachment(data)
    guard kind != .pdf else { throw Problem("照片类型无效。") }
    return "data:" + kind.rawValue + ";base64," + data.base64EncodedString()
  }

  // Decode only a thumbnail, respect EXIF orientation, and omit EXIF/GPS metadata.
  static func photo(_ file: URL) throws -> Data {
    let input = try readFile(file, limit: 12 * MB)
    let options: [CFString: Any] = [
      kCGImageSourceThumbnailMaxPixelSize: 1600,
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
    ]
    let result = NSMutableData()
    guard try Attachment(input) != .pdf,
      let source = CGImageSourceCreateWithData(input as CFData, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
      let dest = CGImageDestinationCreateWithData(result, UTType.png.identifier as CFString, 1, nil)
    else { throw Problem("无法读取照片，请重新选择 PNG 或 JPEG 文件。") }
    CGImageDestinationAddImage(dest, image, nil)
    guard CGImageDestinationFinalize(dest) else { throw Problem("无法处理照片。") }
    return result as Data
  }
}

// RS1 archives contain a gzip member, not a raw zlib or Apple Compression stream.
// Inflate in chunks so a damaged archive cannot allocate unbounded memory.
func deflateData(_ data: Data, decompress: Bool, pdf: Bool = false) throws -> Data {
  let failure = Problem("备份文件损坏或超过大小上限。")
  let limit = pdf ? 8 * MB : (decompress ? 420 * MB : archiveLimit)
  let bits = pdf ? MAX_WBITS : MAX_WBITS + 16
  guard data.count <= (decompress ? archiveLimit : 420 * MB) else { throw failure }
  var stream = z_stream()
  let initial =
    decompress
    ? inflateInit2_(&stream, bits, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size))
    : deflateInit2_(
      &stream, 4, Z_DEFLATED, bits, 8, Z_DEFAULT_STRATEGY, ZLIB_VERSION,
      Int32(MemoryLayout<z_stream>.size))
  guard initial == Z_OK else { throw failure }
  defer { if decompress { inflateEnd(&stream) } else { deflateEnd(&stream) } }
  return try data.withUnsafeBytes { input in
    stream.next_in = UnsafeMutablePointer(mutating: input.bindMemory(to: Bytef.self).baseAddress)
    stream.avail_in = uInt(input.count)
    var output = Data()
    let size = 64 * 1024
    var buffer = [UInt8](repeating: 0, count: size)
    while true {
      let status = buffer.withUnsafeMutableBufferPointer { p -> Int32 in
        stream.next_out = p.baseAddress
        stream.avail_out = uInt(size)
        return decompress ? inflate(&stream, Z_NO_FLUSH) : deflate(&stream, Z_FINISH)
      }
      let written = size - Int(stream.avail_out)
      guard output.count + written <= limit else { throw failure }
      output.append(buffer, count: written)
      if status == Z_STREAM_END && stream.avail_in == 0 { return output }
      guard status == Z_OK && written > 0 else { throw failure }
    }
  }
}

func stamp() -> String {
  let formatter = ISO8601DateFormatter()
  formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  return formatter.string(from: Date()).replacingOccurrences(of: ":", with: "-")
    .replacingOccurrences(of: ".", with: "-")
}

func today() -> String {
  let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: Date())
  return String(format: "%04d-%02d-%02d", parts.year!, parts.month!, parts.day!)
}
