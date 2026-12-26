import Foundation
import JavaScriptCore

struct Database {
  let json: String
  let photos: Set<String>
  let pdfs: Set<String>
  let daily: Bool
  let counts: [Int]
  var files: Set<String> { photos.union(pdfs) }
}

enum Source: String { case empty, library, document, resume, legacy }

// Accessed only from the vault's serial work queue. Share the TS schema instead
// of duplicating the document format or accepting unchecked bridge payloads.
final class Schema {
  private let context: JSContext
  private let reader: JSValue

  init() throws {
    guard let context = JSContext(),
      let path = Bundle.main.url(forResource: "schema", withExtension: "js")
    else { throw Problem("缺少资料校验模块。") }
    let uuid: @convention(block) () -> String = { UUID().uuidString.lowercased() }
    context.setObject(uuid, forKeyedSubscript: "uuid" as NSString)
    context.evaluateScript("globalThis.crypto = {randomUUID: uuid}")
    context.evaluateScript(try String(contentsOf: path, encoding: .utf8))
    guard context.exception == nil, let reader = context.evaluateScript("Schema.read"),
      reader.isObject
    else { throw Problem("资料校验模块未能启动。") }
    self.context = context
    self.reader = reader
  }

  func repair(_ source: String) throws -> String {
    guard
      let fixed = context.objectForKeyedSubscript("Schema")?.forProperty("repairCMap")?.call(
        withArguments: [source]),
      context.exception == nil, fixed.isString, let result = fixed.toString()
    else {
      context.exception = nil
      throw Problem("无法校验 PDF 文字。")
    }
    return result
  }

  func parse(_ source: Source, _ raw: String = "") throws -> Database {
    guard raw.utf8.count <= libraryLimit else { throw Problem("资料库过大，请先导出备份并整理历史版本。") }
    context.exception = nil
    guard let result = reader.call(withArguments: [source.rawValue, raw]), context.exception == nil,
      result.isObject, let json = result.forProperty("json")?.toString(),
      json.utf8.count <= libraryLimit,
      let photos = result.forProperty("photos")?.toArray() as? [String],
      let pdfs = result.forProperty("pdfs")?.toArray() as? [String],
      let daily = result.forProperty("daily")?.toBool(),
      let counts = result.forProperty("counts")?.toArray() as? [Int], counts.count == 3
    else {
      context.exception = nil
      throw Problem("资料结构无效或版本不兼容，原有文件已保留。")
    }
    return Database(json: json, photos: Set(photos), pdfs: Set(pdfs), daily: daily, counts: counts)
  }
}
