import CoreGraphics
import Foundation

// Only process the classic, single xref table produced by our Quartz drawing
// context. Never parse imported/archived PDFs here. Leave unfamiliar encodings
// alone. Replacing the ToUnicode map does not redraw a glyph or change layout.
enum SearchablePDF {
  // Quartz line-wraps dictionaries (including between /ToUnicode and
  // the object number). Only accept a complete, generation-zero reference.
  static func unicodeReference(_ bytes: Data) -> Int? {
    guard bytes.prefix(100).range(of: Data("/Type".utf8)) != nil else { return nil }
    let fields = String(decoding: bytes.prefix(128 * 1024), as: UTF8.self)
      .split(whereSeparator: { $0.isWhitespace })
    guard let type = fields.firstIndex(of: "/Type"), type + 1 < fields.count,
      fields[type + 1] == "/Font",
      let ref = fields.firstIndex(of: "/ToUnicode"), ref + 3 < fields.count,
      fields[ref + 2] == "0", fields[ref + 3] == "R"
    else { return nil }
    return Int(fields[ref + 1])
  }

  static func repair(_ data: Data, schema: Schema) throws -> Data {
    guard let marker = data.range(of: Data("startxref\n".utf8), options: .backwards),
      let index = Int(
        String(
          decoding: data[marker.upperBound...].prefix(while: { (48...57).contains($0) }),
          as: UTF8.self)),
      index > 0, index < marker.lowerBound
    else { return data }
    let table = String(decoding: data[index..<marker.lowerBound], as: UTF8.self)
    let lines = table.split(separator: "\n")
    guard lines.count > 4, lines[0] == "xref", lines[1].hasPrefix("0 "),
      let count = Int(lines[1].dropFirst(2)), count > 0, count < lines.count - 2,
      lines[count + 2] == "trailer", let trailer = table.range(of: "trailer\n")
    else { return data }

    var objects = [(number: Int, start: Int)]()
    var maps = Set<Int>()
    for n in 1..<count {
      let row = lines[n + 2]
      guard let start = Int(row.prefix(10)), start >= 0, start < index else { return data }
      if start == 0 { continue }  // Quartz can reserve an unused font reference.
      guard row.contains(" 00000 n"), data[start...].starts(with: "\(n) 0 obj\n".utf8) else {
        return data
      }
      objects.append((n, start))
    }
    objects.sort { $0.start < $1.start }
    guard let first = objects.first else { return data }
    func end(_ i: Int) -> Int { i + 1 == objects.count ? index : objects[i + 1].start }
    for (i, obj) in objects.enumerated() {
      // Inspect only font dictionaries, never use raw document text as a reference.
      let bytes = data[obj.start..<end(i)]
      guard let key = unicodeReference(bytes) else { continue }
      maps.insert(key)
    }
    guard !maps.isEmpty else { return data }
    var output = Data(data[..<first.start])
    var offsets = Array(repeating: 0, count: count)
    for (i, obj) in objects.enumerated() {
      let original = data[obj.start..<end(i)]
      offsets[obj.number] = output.count
      guard maps.contains(obj.number), let range = original.range(of: Data("\nstream\n".utf8)),
        let stop = original.range(of: Data("\nendstream".utf8), options: .backwards),
        stop.lowerBound > range.upperBound,
        original[..<range.lowerBound].range(of: Data("/Filter /FlateDecode".utf8)) != nil,
        let plain = try? deflateData(
          original[range.upperBound..<stop.lowerBound], decompress: true, pdf: true),
        let text = String(data: plain, encoding: .ascii), text.contains("begincmap")
      else {
        output.append(original)
        continue
      }
      let repaired = try schema.repair(text)
      if repaired == text {
        output.append(original)
        continue
      }
      let replacement = try deflateData(Data(repaired.utf8), decompress: false, pdf: true)
      output.append(
        contentsOf:
          "\(obj.number) 0 obj\n<< /Length \(replacement.count) /Filter /FlateDecode >>\nstream\n"
          .utf8)
      output.append(replacement)
      output.append(contentsOf: "\nendstream\nendobj\n".utf8)
    }
    let xref = output.count
    output.append(contentsOf: "xref\n0 \(count)\n".utf8)
    var free = 0
    for n in (0..<count).reversed() where offsets[n] == 0 {
      offsets[n] = -free
      free = n
    }
    for (key, value) in offsets.enumerated() {
      let row = String(format: "%010d %05d ", abs(value), key == 0 ? 65535 : 0)
      output.append(contentsOf: (row + (value > 0 ? "n \n" : "f \n")).utf8)
    }
    output.append(contentsOf: table[trailer.lowerBound...].utf8)
    output.append(contentsOf: "startxref\n\(xref)\n%%EOF\n".utf8)
    guard let source = CGDataProvider(data: data as CFData),
      let result = CGDataProvider(data: output as CFData),
      let before = CGPDFDocument(source), let after = CGPDFDocument(result),
      before.numberOfPages == after.numberOfPages
    else {
      throw Problem("无法验证导出的 PDF，原有文件已保留。")
    }
    return output
  }
}
