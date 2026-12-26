#if STUDIO_TEST
  import WebKit
  import ScreenCaptureKit

  // Compiled only into the isolated test bundle. There is no test mode,
  // selector bridge, environment path or screenshot code in a release.
  @MainActor enum TestRunner {
    static let home: URL = {
      let root = URL(fileURLWithPath: fm.currentDirectoryPath).appendingPathComponent(
        "output/playwright")
      let name = ProcessInfo.processInfo.environment["STUDIO_CASE"] ?? ""
      precondition(name.range(of: #"^native-[a-zA-Z0-9_-]+$"#, options: .regularExpression) != nil)
      return root.appendingPathComponent(name, isDirectory: true)
    }()
    static var answer = 1
    static var input = "out"
    static var target = "out"
    static func output(_ ext: String) -> URL? { home.appendingPathComponent(target + "." + ext) }
    static func pick(_ extensions: [String]) -> URL? {
      extensions.map { home.appendingPathComponent(input + "." + $0) }.first {
        fm.fileExists(atPath: $0.path)
      }
    }
    static func screenshot(_ app: Desktop, _ name: String) async throws {
      guard #available(macOS 14.4, *) else { return }
      let windows = try await SCShareableContent.currentProcess.windows
      guard
        let window = windows.first(where: { $0.windowID == CGWindowID(app.window.windowNumber) })
      else { throw Problem("Test window unavailable") }
      let filter = SCContentFilter(desktopIndependentWindow: window)
      let settings = SCStreamConfiguration()
      settings.width = Int(app.window.frame.width * app.window.backingScaleFactor)
      settings.height = Int(app.window.frame.height * app.window.backingScaleFactor)
      settings.showsCursor = false
      settings.ignoreShadowsSingleWindow = true
      let image = try await SCScreenshotManager.captureImage(
        contentFilter: filter, configuration: settings)
      let bitmap = NSBitmapImageRep(cgImage: image)
      try bitmap.representation(using: .png, properties: [:])!.write(
        to: home.appendingPathComponent(name + ".png"))
    }
    static func pause(_ ms: UInt64 = 240) async throws {
      try await Task.sleep(nanoseconds: ms * 1_000_000)
    }
    static func check(_ ok: Bool, _ message: String) throws {
      if !ok { throw Problem("Failed: " + message) }
    }
    static func run(_ app: Desktop) async {
      do {
        let wrapped = Data("43 0 obj\n<< /Type /Font /ToUnicode\n128 0 R >>\nendobj".utf8)
        try check(SearchablePDF.unicodeReference(wrapped) == 128, "wrapped PDF font reference")
        let unrelated = Data("<< /Type /Page /ToUnicode 12 0 R >>".utf8)
        try check(SearchablePDF.unicodeReference(unrelated) == nil, "ignore unrelated object")
        let scenario = ProcessInfo.processInfo.environment["STUDIO_SCENARIO"] ?? "full"
        let script = try String(contentsOfFile: "tests/mac/workflows.js", encoding: .utf8)
        let bench = try String(contentsOfFile: "tests/mac/benchmark.js", encoding: .utf8)
        let window = app.window!
        let start = ProcessInfo.processInfo.systemUptime
        func js(_ code: String, _ args: Fields = [:]) async throws -> Any? {
          try await app.web.callAsyncJavaScript(code, arguments: args, in: nil, contentWorld: .page)
        }
        @discardableResult func step(_ key: String, _ value: Any = "") async throws -> Any? {
          let result = try await js(
            script
              + "\ntry {return await workflow(step,value)} catch(e){return {failure:String(e),stack:e.stack}}",
            ["step": key, "value": value])
          if let failure = result as? Fields, let msg = failure["failure"] as? String {
            throw Problem(key + " " + msg + " " + (failure["stack"] as? String ?? ""))
          }
          return result
        }
        func bar(_ key: String) async throws {
          guard
            let item = window.toolbar?.items.first(where: { $0.itemIdentifier.rawValue == key }),
            let action = item.action, item.isEnabled
          else { throw Problem("Disabled toolbar: " + key) }
          try check(NSApp.sendAction(action, to: item.target, from: item), "toolbar " + key)
          try await pause()
        }
        func command(_ action: Any) async throws {
          app.send(action)
          try await pause()
        }
        func shot(_ name: String) async throws {
          if ProcessInfo.processInfo.environment["STUDIO_SHOTS"] != "1" { return }
          app.show()
          try await pause(350)
          try await screenshot(app, name)
        }
        func fileName() throws -> String {
          let data = try Data(contentsOf: home.appendingPathComponent("Library/library.json"))
          let json = try JSONSerialization.jsonObject(with: data) as! Fields
          let doc = (json["resumes"] as! [Fields])[0]["doc"] as! Fields
          return (doc["profile"] as! Fields)["name"] as! String
        }
        func testVisibility(_ visible: Bool) async throws {
          for _ in 0..<100 {
            if window.isVisible == visible { return }
            try await pause(40)
          }
          throw Problem("Visibility: \(visible)")
        }
        for _ in 0..<200 {
          if app.ready { break }
          try await pause(75)
        }
        guard app.ready else { throw Problem("Editor not ready") }
        print("Ready", Int((ProcessInfo.processInfo.systemUptime - start) * 1000), "ms", scenario)
        try await pause()
        try await step("start", app.appearance["effective"]!)
        if scenario == "bench" {
          try await step("open")
          for _ in 0..<3 {
            let metrics =
              try await js(bench + "\nreturn JSON.stringify(await benchmark())") as? String ?? ""
            print("Metrics", metrics)
            try await pause(350)
          }
          exit(0)
        }
        if scenario == "reopen" {
          try await step("open")
          try check(try await step("saved") as? String == "退出时保存", "quit flush")
          try check(app.mode == "dark", "appearance retained")
          print("OK saved on quit, theme and document reopened")
          exit(0)
        }
        let sidebar = app.workspace.sidebar
        let table = sidebar.outline.table
        if #available(macOS 26, *), app.appearance["vibrancy"] as? Bool == true {
          try check(
            sidebar.subviews.contains(where: { $0 is NSGlassEffectView }), "glass not mounted")
        }
        try app.setMode("light")
        try await pause()
        let full = window.frame
        if scenario == "gallery" {
          let shown = try await step("gallery") as? Int ?? 0
          try check(shown > 0 && shown < 60, "eager thumbnail count")
          print("OK recovered 60 documents,", shown, "initial previews, scroll, search and open")
          exit(0)
        }
        if scenario == "multi" {
          try await step("open")
          try await pause()
          let n = try await step("layout") as? Int ?? 0
          try check(n > 1, "automatic pagination")
          target = "multi"
          try await bar("export")
          try await step("exported")
          try await step("single")
          try await pause()
          try check(
            window.toolbar?.items.first(where: { $0.itemIdentifier.rawValue == "export" })?
              .isEnabled == false, "single page overflow protection")
          let height = try await step("long") as? Double ?? 0
          try await pause()
          target = "long"
          try await bar("export")
          try await step("exported")
          try await step("auto")
          try await step("templates")
          try atomic(
            JSONSerialization.data(withJSONObject: ["count": n, "height": height]),
            to: home.appendingPathComponent("layout.json"))
          print("OK multipage", n, "long sheet", height, "mm, overflow and all templates")
          exit(0)
        }
        if scenario == "exchange" {
          try await command("settings")
          try await step("restore")
          try await step("open")
          try await step("photo")
          try await bar("home")
          try await command("choose")
          try await step("photo")
          try await bar("home")
          try await step("drop")
          try await command("save")
          print("OK legacy library, document, picture and JSON drop")
          exit(0)
        }
        try await shot("welcome")
        try await step("sample")
        try await pause()
        try check(table.numberOfRows == 6, "outline rows")
        try await step("layout")
        try await shot("editor")
        try app.setMode("dark")
        try await step("theme", "dark")
        try await shot("editor-dark")
        window.setFrame(NSRect(x: full.minX, y: full.minY, width: 980, height: 650), display: true)
        try await pause(360)
        try await step("layout")
        try await shot("compact")
        sidebar.setMaterial(false)
        try await pause()
        if #available(macOS 26, *) {
          try check(
            !sidebar.subviews.contains(where: { $0 is NSGlassEffectView }), "solid fallback")
        }
        try await shot("solid")
        window.setFrame(full, display: true)
        try app.setMode("system")
        try await bar("preview")
        try await step("preview")
        try await bar("preview")
        try await bar("zoomOut")
        try await command("fitWidth")
        try await command("toggleOutline")
        try check(sidebar.isHidden, "hide outline")
        try await command("toggleOutline")
        try check(!sidebar.isHidden, "show outline")
        guard let move = sidebar.outline.move(from: 1, to: 2) else { throw Problem("section drag") }
        try await command(move)
        try check(
          try await js("return document.querySelector('.scaled-sheet .rs-section').innerText")
            as? String == "项目经历", "moved section")
        try await bar("undoDocument")
        try await bar("redoDocument")
        try await bar("undoDocument")
        try check(
          try await js("return document.querySelector('.scaled-sheet .rs-section').innerText")
            as? String == "工作经历", "restored order")
        print("OK AppKit navigation, zoom, appearance, structure, undo")
        try await bar("export")
        try await step("exported")
        try await step("inline")
        try await pause(450)
        try await bar("version")
        try await step("version")
        try await step("edit", "修改之后")
        try await bar("history")
        try await step("history", 2)
        try await pause(450)
        try check(try fileName() == "林知夏测试", "restore version")
        try await command("document")
        try await step("document")
        try await bar("home")
        try await shot("library")
        try await command("settings")
        try await step("mode", "dark")
        try await step("backup")
        try await command("home")
        try await step("open")
        try await pause(360)
        try await step("edit", "关闭时保存")
        window.performClose(nil)
        try await testVisibility(false)
        try check(try fileName() == "关闭时保存", "hide flush")
        _ = app.applicationShouldHandleReopen(NSApp, hasVisibleWindows: false)
        try await testVisibility(true)
        try check(try await step("saved") as? String == "关闭时保存", "dock retained")
        try await bar("undoDocument")
        try await pause(480)
        try check(try fileName() == "林知夏测试", "undo after Dock reopen")
        // A directory in place of the previous record forces rename to fail.
        let blocked = home.appendingPathComponent("Library/library.previous.json")
        let saved = home.appendingPathComponent("held.json")
        try fm.moveItem(at: blocked, to: saved)
        try fm.createDirectory(at: blocked, withIntermediateDirectories: false)
        try await step("edit", "等待重试")
        window.performClose(nil)
        try await step("selector", ".toast.error")
        try check(window.isVisible && (try fileName()) == "林知夏测试", "failed close")
        NSApp.terminate(nil)
        for _ in 0..<100 {
          if !app.terminating { break }
          try await pause(40)
        }
        try check(window.isVisible && !app.terminating, "failed quit")
        try fm.removeItem(at: blocked)
        try fm.moveItem(at: saved, to: blocked)
        try await command("save")
        try check(try fileName() == "等待重试", "save retry")
        try await step("edit", "退出时保存")
        print("OK PDF, composition, photos, archive, restore, failed writes, Dock and retry")
        fflush(stdout)
        NSApp.terminate(nil)
      } catch {
        print("TEST ERROR", error)
        if ProcessInfo.processInfo.environment["STUDIO_SHOTS"] == "1" {
          try? await screenshot(app, "failure")
        }
        exit(1)
      }
    }
  }
#endif
