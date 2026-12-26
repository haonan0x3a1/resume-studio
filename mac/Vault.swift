import Foundation

typealias Fields = [String: Any]
struct ImportPlan {
  let database: Database
  let assets: [String: Data]
}

// One serial executor owns all schema and filesystem mutations. The event
// loop remains responsive during compression, hashing and atomic writes.
final class Storage: @unchecked Sendable {
  private let queue = DispatchQueue(label: "app.resumestudio.storage", qos: .userInitiated)
  private let home: URL
  private var vault: Vault?
  init(home: URL) { self.home = home }
  func perform<T>(_ work: @escaping (Vault) throws -> T) async throws -> T {
    try await withCheckedThrowingContinuation { reply in
      queue.async { [self] in
        autoreleasepool {
          do {
            let current = try vault ?? Vault(home: home)
            vault = current
            reply.resume(returning: try work(current))
          } catch { reply.resume(throwing: error) }
        }
      }
    }
  }
}

final class Vault {
  let root, assets, backups, store, previous: URL
  let schema: Schema
  private var warning = ""
  private var checkedDay = ""

  init(home: URL) throws {
    schema = try Schema()
    root = home.appendingPathComponent("Library", isDirectory: true)
    assets = root.appendingPathComponent("assets", isDirectory: true)
    backups = root.appendingPathComponent("backups", isDirectory: true)
    store = root.appendingPathComponent("library.json")
    previous = root.appendingPathComponent("library.previous.json")
    for dir in [root, assets, backups] {
      try fm.createDirectory(
        at: dir, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    }
  }

  func get(_ id: String) throws -> Data {
    guard id.utf8.count == 64,
      id.utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) })
    else { throw Problem("附件标识无效。") }
    let data = try readFile(assets.appendingPathComponent(id), limit: 32 * MB)
    guard digest(data) == id else { throw Problem("附件内容校验失败。") }
    return data
  }

  @discardableResult func put(_ data: Data) throws -> String {
    _ = try Attachment(data)
    guard data.count <= 32 * MB else { throw Problem("单个附件超过 32 MB，无法归档。") }
    let id = digest(data)
    if (try? get(id)) == nil { try atomic(data, to: assets.appendingPathComponent(id)) }
    return id
  }

  private func read(_ url: URL) throws -> Database {
    let bytes = try readFile(url, limit: libraryLimit)
    guard let json = String(data: bytes, encoding: .utf8) else { throw Problem("资料库编码损坏。") }
    return try schema.parse(.library, json)
  }

  private var exists: Bool {
    fm.fileExists(atPath: store.path) || fm.fileExists(atPath: previous.path)
  }
  func openLibrary() throws -> Database {
    guard exists else { return try schema.parse(.empty) }
    if let db = try? read(store) { return db }
    guard let fallback = try? read(previous) else {
      throw Problem("本地资料库无法读取，未覆盖文件。请从备份恢复。")
    }
    if fm.fileExists(atPath: store.path) {
      try fm.copyItem(at: store, to: root.appendingPathComponent("library.json.invalid-" + stamp()))
    }
    try atomic(Data(fallback.json.utf8), to: store)
    warning = "已恢复上一次有效保存，异常文件仍保留在资料库目录。"
    return fallback
  }

  func initial(_ db: Database) -> Fields {
    var photos = [String: String]()
    for id in db.photos {
      do { photos[id] = try Attachment.image(get(id)) } catch {
        warning = "有照片附件缺失，请从完整备份恢复或重新选择照片。"
      }
    }
    do { try daily(db) } catch { warning = "自动备份失败，请检查磁盘空间和附件。" }
    defer { warning = "" }
    return [
      "json": db.json, "photos": photos, "warning": warning,
      "folder": (root.path as NSString).abbreviatingWithTildeInPath,
      "version": Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
        ?? "",
    ]
  }

  func save(_ raw: String) throws -> String {
    let db = try schema.parse(.library, raw)
    let data = Data(db.json.utf8)
    if fm.fileExists(atPath: store.path) {
      let old = try readFile(store, limit: libraryLimit)
      if old != data {
        try atomic(old, to: previous)
        try atomic(data, to: store)
      }
    } else {
      try atomic(data, to: store)
    }
    do { try daily(db) } catch { return "本地保存成功，但自动备份失败，请检查磁盘空间和附件。" }
    return ""
  }

  func pack(_ db: Database, document: Bool = false) throws -> Data {
    var total = 0
    var encoded = [String: String]()
    for key in db.files {
      let data = try get(key)
      total += data.count
      guard total <= archiveLimit else { throw Problem("附件总量超过 250 MB，无法导出完整备份。") }
      guard try (Attachment(data) == .pdf) == db.pdfs.contains(key) else {
        throw Problem("附件类型不匹配。")
      }
      encoded[key] = data.base64EncodedString()
    }
    let kind = document ? "resume" : "library"
    // db.json is the validated and serialized output of the shared schema.
    var body = Data("{\"format\":\"resume-studio/1\",\"type\":\"\(kind)\",\"data\":".utf8)
    body.append(contentsOf: db.json.utf8)
    body.append(contentsOf: ",\"assets\":".utf8)
    body.append(
      try JSONSerialization.data(withJSONObject: encoded, options: .withoutEscapingSlashes))
    body.append(0x7d)
    let compressed = try deflateData(body, decompress: false)
    var bytes = Data("RS1\n\(digest(compressed))\n".utf8)
    bytes.append(compressed)
    return bytes
  }

  func unpack(_ data: Data, document: Bool = false) throws -> ImportPlan {
    let invalid = Problem("文件已损坏或格式不受支持，现有资料未改变。")
    guard data.count > 69, data.count <= archiveLimit + 69, data.starts(with: "RS1\n".utf8),
      data[68] == 10
    else { throw invalid }
    let member = data.dropFirst(69)
    guard digest(member) == String(data: data[4..<68], encoding: .ascii) else { throw invalid }
    let body = try deflateData(member, decompress: true)
    guard let file = try JSONSerialization.jsonObject(with: body) as? Fields,
      file["format"] as? String == "resume-studio/1",
      file["type"] as? String == (document ? "resume" : "library"),
      let payload = file["data"] as? Fields, let contents = file["assets"] as? [String: String]
    else { throw invalid }
    let json = try JSONSerialization.data(withJSONObject: payload, options: .withoutEscapingSlashes)
    let db = try schema.parse(document ? .resume : .library, String(decoding: json, as: UTF8.self))
    var files = [String: Data]()
    var total = 0
    guard db.pdfs.isDisjoint(with: db.photos) else { throw invalid }
    for key in db.files {
      guard let raw = contents[key], raw.utf8.count <= 45 * MB,
        let b = Data(base64Encoded: raw), b.count <= 32 * MB, digest(b) == key,
        try (Attachment(b) == .pdf) == db.pdfs.contains(key)
      else { throw Problem("附件缺失或校验失败，未导入。") }
      total += b.count
      guard total <= archiveLimit else { throw invalid }
      files[key] = b
    }
    return ImportPlan(database: db, assets: files)
  }

  func importOne(_ data: Data, legacy: Bool) throws -> Fields {
    let db: Database
    if legacy {
      guard data.count <= 8 * MB, let json = String(data: data, encoding: .utf8) else {
        throw Problem("旧版 JSON 不可读或超过 8 MB。")
      }
      db = try schema.parse(.legacy, json)
    } else {
      let plan = try unpack(data, document: true)
      for bytes in plan.assets.values { try put(bytes) }
      db = plan.database
    }
    var photos = [String: String]()
    for key in db.photos { photos[key] = try Attachment.image(get(key)) }
    return ["json": db.json, "photos": photos]
  }

  func restore(_ plan: ImportPlan) throws -> Fields {
    if exists {
      let token = stamp()
      // Failed backup writes must stop the restore. If the original cannot
      // be parsed, preserve its bytes and leave all hashed assets in place.
      if let old = try? pack(openLibrary()) {
        try atomic(old, to: backups.appendingPathComponent("before-restore-\(token).resumebackup"))
      } else {
        let folder = backups.appendingPathComponent("unreadable-" + token)
        try fm.createDirectory(
          at: folder, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        for file in [store, previous] where fm.fileExists(atPath: file.path) {
          try fm.copyItem(at: file, to: folder.appendingPathComponent(file.lastPathComponent))
        }
      }
    }
    for bytes in plan.assets.values { try put(bytes) }
    let data = Data(plan.database.json.utf8)
    try atomic(data, to: previous)
    try atomic(data, to: store)
    warning = ""
    return initial(plan.database)
  }

  private func daily(_ db: Database) throws {
    guard db.daily else { return }
    let day = today()
    guard checkedDay != day else { return }
    let file = backups.appendingPathComponent("daily-" + day + ".resumebackup")
    if !fm.fileExists(atPath: file.path) { try atomic(pack(db), to: file) }
    let names = try fm.contentsOfDirectory(atPath: backups.path)
      .filter {
        $0.range(of: #"^daily-\d{4}-\d{2}-\d{2}\.resumebackup$"#, options: .regularExpression)
          != nil
      }
      .sorted()
    for old in names.dropLast(7) { try fm.removeItem(at: backups.appendingPathComponent(old)) }
    checkedDay = day
  }
}
