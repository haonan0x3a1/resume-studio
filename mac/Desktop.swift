import AppKit
import WebKit

@main struct Studio {
  @MainActor static func main() {
    let app = NSApplication.shared
    let delegate = Desktop()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    withExtendedLifetime(delegate) { app.run() }
  }
}

@MainActor
final class Desktop: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate,
  WKScriptMessageHandlerWithReply
{
  var window: NSWindow!
  var web: WKWebView!
  var workspace: WorkspaceView!
  lazy var toolbar = Toolbar(owner: self)
  var mode = "system"
  var modes = [String: NSMenuItem]()
  var ready = false
  var terminating = false
  var quitApproved = false
  var closeToken = 0
  var hideAfterFullScreen: Int?
  var queuedCommand: Any?
  private var lock: Int32 = -1
  let home: URL = {
    #if STUDIO_TEST
      return TestRunner.home
    #else
      #if STUDIO_DEV
        let folder = "Resume Studio Dev"
      #else
        let folder = "Resume Studio"
      #endif
      return fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent(folder, isDirectory: true)
    #endif
  }()
  lazy var storage = Storage(home: home)
  let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web")!

  func present(_ error: Error) {
    let alert = NSAlert(error: error)
    if let window, window.attachedSheet == nil {
      alert.beginSheetModal(for: window)
    } else {
      alert.runModal()
    }
  }
  private func acquire() throws -> Bool {
    try fm.createDirectory(
      at: home, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    lock = open(
      home.appendingPathComponent(".studio.lock").path, O_RDWR | O_CREAT | O_CLOEXEC, 0o600)
    guard lock >= 0 else { throw Problem("无法打开本机资料库目录。") }
    #if !STUDIO_TEST
      let running = NSRunningApplication.runningApplications(
        withBundleIdentifier: Bundle.main.bundleIdentifier!
      )
      .first { $0.processIdentifier != getpid() && !$0.isTerminated }
      if let running {
        running.activate(options: [.activateAllWindows])
        return false
      }
    #endif
    return flock(lock, LOCK_EX | LOCK_NB) == 0
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    do {
      guard try acquire() else {
        NSApp.terminate(nil)
        return
      }
    } catch {
      present(error)
      NSApp.terminate(nil)
      return
    }
    menus()
    let saved = preference("appearance.json")["mode"] as? String ?? "system"
    try? setMode(saved, remember: false)
    NSWindow.allowsAutomaticWindowTabbing = false
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.preferences.javaScriptCanOpenWindowsAutomatically = false
    config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "studio")
    web = WKWebView(frame: .init(x: 0, y: 0, width: 960, height: 760), configuration: config)
    web.navigationDelegate = self
    web.allowsBackForwardNavigationGestures = false
    web.allowsMagnification = false
    web.underPageBackgroundColor = .windowBackgroundColor
    let frame = initialFrame()
    window = NSWindow(
      contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered, defer: false)
    window.title = "Resume Studio"
    window.isReleasedWhenClosed = false
    window.minSize = NSSize(width: min(980, frame.width), height: min(650, frame.height))
    window.delegate = self
    window.toolbarStyle = .unified
    window.tabbingMode = .disallowed
    workspace = WorkspaceView(owner: self, editor: web)
    window.contentView = workspace
    toolbar.update(["screen": "home", "modal": true])
    window.setFrame(frame, display: false)
    NSWorkspace.shared.notificationCenter.addObserver(
      self, selector: #selector(appearanceChanged),
      name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil)
    appearanceChanged()
    web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
    #if STUDIO_TEST
      Task { await TestRunner.run(self) }
    #endif
  }

  func webView(
    _ view: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    let allow =
      !ready && action.targetFrame?.isMainFrame == true && action.request.url == page
      && action.navigationType == .other
    decisionHandler(allow ? .allow : .cancel)
  }
  func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
    if !window.isVisible { show() }
  }
  func webView(
    _ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    show()
    present(error)
  }
  func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
    ready = false
    show()
    let alert = NSAlert()
    alert.messageText = "编辑器意外停止"
    alert.informativeText = "将重新载入最近一次保存的内容。尚未保存的编辑可能丢失。"
    alert.addButton(withTitle: "重新打开")
    alert.beginSheetModal(for: window) { [weak self] _ in
      guard let self else { return }
      self.web.loadFileURL(self.page, allowingReadAccessTo: self.page.deletingLastPathComponent())
    }
  }
  func apply(_ state: Fields) {
    let editor = state["screen"] as? String == "editor"
    let hidden = editor && !(state["outline"] is [Fields])
    if workspace.sidebar.isHidden != hidden {
      workspace.sidebar.isHidden = hidden
      workspace.needsLayout = true
    }
    workspace.sidebar.update(state)
    if workspace.editing != editor {
      workspace.editing = editor
      workspace.needsLayout = true
      workspace.needsDisplay = true
    }
    toolbar.update(state)
    if !ready {
      ready = true
      show()
      if let cmd = queuedCommand {
        queuedCommand = nil
        send(cmd)
      }
    }
  }

  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    guard message.webView === web, message.frameInfo.isMainFrame,
      message.frameInfo.request.url == page,
      let args = message.body as? Fields, let action = args["action"] as? String
    else {
      replyHandler(nil, "请求来源无效。")
      return
    }
    if action == "chrome" {
      apply(args)
      replyHandler(true, nil)
      return
    }
    Task { @MainActor in
      do { replyHandler(try await handle(action, args), nil) } catch {
        replyHandler(nil, error.localizedDescription)
      }
    }
  }
}
