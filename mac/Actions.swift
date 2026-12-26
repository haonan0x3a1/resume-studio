import AppKit
import UniformTypeIdentifiers

@MainActor extension Desktop {
  private func pick(_ title: String, _ extensions: [String]) async -> URL? {
    #if STUDIO_TEST
      return TestRunner.pick(extensions)
    #else
      let panel = NSOpenPanel()
      panel.title = title
      panel.allowedContentTypes = extensions.compactMap { UTType(filenameExtension: $0) }
      panel.canChooseDirectories = false
      panel.allowsMultipleSelection = false
      guard await panel.beginSheetModal(for: window) == .OK, let url = panel.url,
        extensions.contains(url.pathExtension.lowercased())
      else { return nil }
      return url
    #endif
  }
  private func output(_ title: String, _ name: String, _ ext: String) async throws -> URL? {
    #if STUDIO_TEST
      return TestRunner.output(ext)
    #else
      let clean = String(
        name.components(
          separatedBy: CharacterSet(charactersIn: "\\/:*?\"<>|").union(.controlCharacters)
        )
        .joined(separator: "-").trimmingCharacters(in: .whitespacesAndNewlines).prefix(84))
      let panel = NSSavePanel()
      panel.title = title
      panel.nameFieldStringValue = (clean.isEmpty ? "简历" : clean) + "." + ext
      panel.allowedContentTypes = [UTType(filenameExtension: ext) ?? .data]
      panel.canCreateDirectories = true
      guard await panel.beginSheetModal(for: window) == .OK, let file = panel.url else {
        return nil
      }
      guard file.pathExtension.lowercased() == ext else { throw Problem("请使用 .\(ext) 扩展名。") }
      return file
    #endif
  }
  private func ask(_ title: String, _ detail: String, _ labels: [String]) async -> Int {
    #if STUDIO_TEST
      return TestRunner.answer
    #else
      let panel = NSAlert()
      panel.messageText = title
      panel.informativeText = detail
      for label in labels { panel.addButton(withTitle: label) }
      return await panel.beginSheetModal(for: window).rawValue
        - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue
    #endif
  }
  private func photo() async throws -> Fields? {
    guard let file = await pick("选择证件照", ["png", "jpg", "jpeg"]) else { return nil }
    return try await storage.perform { vault in
      let png = try Attachment.photo(file)
      return ["id": try vault.put(png), "data": try Attachment.image(png)]
    }
  }

  private func importResume(_ args: Fields) async throws -> Any {
    let legacy: Bool
    let result: Fields
    if let base64 = args["base64"] as? String {
      legacy = args["legacy"] as? Bool == true
      result = try await storage.perform { vault in
        guard let data = Data(base64Encoded: base64) else { throw Problem("无法读取拖入的文件。") }
        return try vault.importOne(data, legacy: legacy)
      }
    } else {
      guard let file = await pick("导入可编辑简历或旧版 JSON", ["resume", "json"]) else { return NSNull() }
      legacy = file.pathExtension.lowercased() == "json"
      result = try await storage.perform { vault in
        try vault.importOne(
          readFile(file, limit: legacy ? 8 * MB : archiveLimit + 69), legacy: legacy)
      }
    }
    if legacy {
      let choice = await ask(
        "要一起导入证件照吗？", "旧版 JSON 只保存了照片路径。你可以选择一张本地照片，也可以稍后在个人信息中添加。", ["选择照片", "暂不添加", "取消导入"])
      if choice == 0, let image = try await photo() {
        return result.merging(["photo": image]) { _, new in new }
      }
      if choice != 1 && choice != 0 { return NSNull() }
    }
    return result
  }

  @objc func showFolder() {
    Task { do { _ = try await handle("folder", ["kind": "root"]) } catch { present(error) } }
  }

  func handle(_ action: String, _ args: Fields) async throws -> Any {
    func text(_ key: String) throws -> String {
      guard let value = args[key] as? String else { throw Problem("无效的请求。") }
      return value
    }
    switch action {
    case "init":
      var result = try await storage.perform { vault in try vault.initial(vault.openLibrary()) }
      result["appearance"] = appearance
      return result
    case "appearance":
      try setMode(text("mode"))
      return true
    case "save":
      let json = try text("json")
      return try await storage.perform { try $0.save(json) }
    case "folder":
      let library = try text("kind") == "root"
      let folder = try await storage.perform { library ? $0.root : $0.backups }
      guard NSWorkspace.shared.open(folder) else { throw Problem("无法在访达中打开目录。") }
      return true
    case "photo":
      if let image = try await photo() { return image }
      return NSNull()
    case "import": return try await importResume(args)
    case "document":
      let raw = try text("json")
      guard let out = try await output("导出可编辑简历", text("title"), "resume") else { return false }
      try await storage.perform { vault in
        let db = try vault.schema.parse(.document, raw)
        try atomic(vault.pack(db, document: true), to: out)
      }
      return true
    case "backup":
      guard let out = try await output("导出完整备份", "我的简历库-" + today(), "resumebackup") else {
        return false
      }
      try await storage.perform { vault in
        try atomic(vault.pack(vault.openLibrary()), to: out)
      }
      return true
    case "restore":
      guard let file = await pick("恢复完整备份", ["resumebackup"]) else { return NSNull() }
      let plan = try await storage.perform { vault in
        try vault.unpack(readFile(file, limit: archiveLimit + 69))
      }
      let n = plan.database.counts
      guard
        await ask(
          "用这份备份替换当前资料库？", "备份包含 \(n[0]) 份简历、\(n[1]) 个历史版本和 \(n[2]) 条经历。恢复前会在备份目录保留现有资料。",
          ["取消", "恢复备份"]) == 1
      else { return NSNull() }
      var result = try await storage.perform { try $0.restore(plan) }
      result["appearance"] = appearance
      return result
    case "print":
      guard let out = try await output("导出 PDF", text("title"), "pdf") else { return NSNull() }
      let bytes = try await PaperPDF().make(args)
      let id = try await storage.perform { vault in
        let searchable = try SearchablePDF.repair(bytes, schema: vault.schema)
        let key = try vault.put(searchable)
        try atomic(searchable, to: out)
        return key
      }
      return ["id": id, "name": out.lastPathComponent]
    case "copyPDF":
      let id = try text("id")
      guard let out = try await output("另存归档 PDF", text("title"), "pdf") else { return false }
      try await storage.perform { vault in
        guard try vault.openLibrary().pdfs.contains(id) else { throw Problem("找不到该版本的 PDF。") }
        let data = try vault.get(id)
        guard try Attachment(data) == .pdf else { throw Problem("文件类型无效。") }
        try atomic(data, to: out)
      }
      return true
    default: throw Problem("不支持此操作。")
    }
  }
}
