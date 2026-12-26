import AppKit
import WebKit

@MainActor extension Desktop {
  func preference(_ name: String) -> Fields {
    guard let bytes = try? readFile(home.appendingPathComponent(name), limit: 4096),
      let fields = try? JSONSerialization.jsonObject(with: bytes) as? Fields
    else { return [:] }
    return fields
  }
  func writePreference(_ name: String, _ fields: Fields) throws {
    try atomic(
      JSONSerialization.data(withJSONObject: fields), to: home.appendingPathComponent(name))
  }

  var appearance: Fields {
    let workspace = NSWorkspace.shared
    let contrast = workspace.accessibilityDisplayShouldIncreaseContrast
    let dark = NSApp.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
    return [
      "mode": mode, "effective": dark ? "dark" : "light", "contrast": contrast,
      "vibrancy": !contrast && !workspace.accessibilityDisplayShouldReduceTransparency,
    ]
  }
  func setMode(_ next: String, remember: Bool = true) throws {
    guard ["system", "light", "dark"].contains(next) else { throw Problem("请选择跟随系统、浅色或深色。") }
    if remember { try writePreference("appearance.json", ["mode": next]) }
    mode = next
    NSApp.appearance =
      next == "system" ? nil : NSAppearance(named: next == "dark" ? .darkAqua : .aqua)
    appearanceChanged()
  }
  @objc func appearanceChanged() {
    let fields = appearance
    for (id, menu) in modes { menu.state = id == mode ? .on : .off }
    workspace?.sidebar.setMaterial(fields["vibrancy"] as? Bool == true)
    workspace?.sidebar.needsLayout = true
    workspace?.sidebar.outline.table.reloadData()
    workspace?.needsDisplay = true
    if ready {
      web.callAsyncJavaScript(
        "window.desktop.appearance(state)", arguments: ["state": fields], in: nil, in: .page)
    }
  }

  // Electron 1.1 stored a top-left origin in logical points. Retain it even
  // when switching between screens of different scales or unplugging one.
  private var top: CGFloat { NSScreen.screens.first?.frame.maxY ?? 0 }
  func initialFrame() -> NSRect {
    let old = preference("window.json")
    let w = old["width"] as? CGFloat ?? 1392
    let h = old["height"] as? CGFloat ?? 904
    let x = old["x"] as? CGFloat ?? 0
    let y = old["y"] as? CGFloat ?? 0
    let last = NSRect(x: x, y: top - y - h, width: w, height: h)
    let screen =
      NSScreen.screens.first(where: { $0.frame.contains(NSPoint(x: last.midX, y: last.midY)) })
      ?? NSScreen.main
    let area = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1392, height: 904)
    let width = min(area.width, max(980, w))
    let height = min(area.height, max(650, h))
    let proposedX = old.isEmpty ? area.midX - width / 2 : x
    let proposedY = old.isEmpty ? area.midY - height / 2 : last.minY
    return NSRect(
      x: min(area.maxX - width, max(area.minX, proposedX)),
      y: min(area.maxY - height, max(area.minY, proposedY)), width: width, height: height
    ).integral
  }
  func storeFrame() {
    guard let window, !window.styleMask.contains(.fullScreen), !window.isMiniaturized else {
      return
    }
    let f = window.frame
    try? writePreference(
      "window.json",
      ["x": Int(f.minX), "y": Int(top - f.maxY), "width": Int(f.width), "height": Int(f.height)])
  }

  func show() {
    guard let window, !terminating else { return }
    closeToken += 1
    hideAfterFullScreen = nil
    if window.isMiniaturized { window.deminiaturize(nil) }
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }
  func send(_ command: Any) {
    guard !terminating, window.attachedSheet == nil else { return }
    if !window.isVisible || window.isMiniaturized { show() }
    guard ready else {
      queuedCommand = command
      return
    }
    web.callAsyncJavaScript(
      "await window.desktop.command(cmd)", arguments: ["cmd": command], in: nil, in: .page)
  }
  func flush() async -> Bool {
    guard ready else { return true }
    do {
      let ok = try await web.callAsyncJavaScript(
        "return await window.desktop.flush()", in: nil, contentWorld: .page)
      return ok as? Bool == true
    } catch { return false }
  }
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    guard !terminating, sender.attachedSheet == nil else { return false }
    storeFrame()
    closeToken += 1
    let token = closeToken
    Task { @MainActor in
      guard await flush(), closeToken == token, !terminating else { return }
      if sender.styleMask.contains(.fullScreen) {
        hideAfterFullScreen = token
        sender.toggleFullScreen(nil)
      } else {
        sender.orderOut(nil)
      }
    }
    return false
  }
  func windowDidExitFullScreen(_ notification: Notification) {
    guard let request = hideAfterFullScreen, request == closeToken else { return }
    hideAfterFullScreen = nil
    if !terminating { window.orderOut(nil) }
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool
  {
    show()
    return false
  }
  func applicationDidBecomeActive(_ notification: Notification) {
    if let window, !window.isVisible && !window.isMiniaturized && !NSApp.isHidden { show() }
  }
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    guard let window else { return .terminateNow }
    if quitApproved || !ready { return .terminateNow }
    guard !terminating, window.attachedSheet == nil else { return .terminateCancel }
    storeFrame()
    terminating = true
    closeToken += 1
    // Keep the normal event loop running. AppKit's nested termination
    // loop can block the WKScriptMessage reply needed by the final save.
    // Only a new, explicitly approved terminate request may exit.
    Task { @MainActor in
      if await flush() {
        quitApproved = true
        sender.terminate(nil)
      } else {
        terminating = false
        show()
      }
    }
    return .terminateCancel
  }
}
