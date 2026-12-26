import AppKit

@MainActor extension Desktop {
  func command(
    _ name: String, _ id: String, _ key: String = "",
    _ modifiers: NSEvent.ModifierFlags = [.command]
  ) -> NSMenuItem {
    let item = NSMenuItem(title: name, action: #selector(action(_:)), keyEquivalent: key)
    item.keyEquivalentModifierMask = modifiers
    item.representedObject = id
    item.target = self
    return item
  }
  @objc func navigate(_ sender: NSButton) {
    guard let key = sender.identifier?.rawValue else { return }
    send("tab:" + key)
  }
  @objc func action(_ sender: Any) {
    let id =
      (sender as? NSMenuItem)?.representedObject as? String
      ?? (sender as? NSToolbarItem)?.itemIdentifier.rawValue
    guard let id else { return }
    if id.hasPrefix("mode:") {
      do { try setMode(String(id.dropFirst(5))) } catch { present(error) }
    } else {
      send(id)
    }
  }
  func menus() {
    let main = NSMenu()
    func group(_ title: String) -> NSMenu {
      let item = NSMenuItem()
      let menu = NSMenu(title: title)
      main.addItem(item)
      item.submenu = menu
      return menu
    }
    let app = group("Resume Studio")
    app.addItem(
      withTitle: "关于 Resume Studio",
      action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
    app.addItem(command("设置…", "settings", ","))
    app.addItem(.separator())
    app.addItem(
      withTitle: "隐藏 Resume Studio", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
    app.addItem(
      withTitle: "隐藏其他", action: #selector(NSApplication.hideOtherApplications(_:)),
      keyEquivalent: "h"
    ).keyEquivalentModifierMask = [.command, .option]
    app.addItem(
      withTitle: "显示全部", action: #selector(NSApplication.unhideAllApplications(_:)),
      keyEquivalent: "")
    app.addItem(.separator())
    app.addItem(
      withTitle: "退出 Resume Studio", action: #selector(NSApplication.terminate(_:)),
      keyEquivalent: "q")
    let file = group("文件")
    file.addItem(command("新建简历", "new", "n"))
    file.addItem(command("导入简历…", "choose", "o"))
    file.addItem(command("返回简历库", "home", "h", [.command, .shift]))
    file.addItem(.separator())
    file.addItem(command("重命名简历…", "rename"))
    file.addItem(command("保存", "save", "s"))
    file.addItem(command("保存版本…", "version", "s", [.command, .shift]))
    file.addItem(command("导出 PDF…", "export", "p"))
    file.addItem(command("导出可编辑简历…", "document"))
    file.addItem(.separator())
    file.addItem(
      withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
    let edit = group("编辑")
    edit.addItem(command("撤销", "undo", "z"))
    edit.addItem(command("重做", "redo", "z", [.command, .shift]))
    edit.addItem(.separator())
    edit.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
    edit.addItem(withTitle: "复制", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    edit.addItem(
      withTitle: "粘贴并匹配样式", action: #selector(NSTextView.pasteAsPlainText(_:)), keyEquivalent: "v"
    ).keyEquivalentModifierMask = [.command, .option, .shift]
    edit.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    edit.addItem(command("搜索简历", "search", "f"))
    let view = group("显示")
    let parent = NSMenuItem(title: "外观", action: nil, keyEquivalent: "")
    let appearance = NSMenu()
    for (id, label) in [("system", "跟随系统"), ("light", "浅色"), ("dark", "深色")] {
      let item = command(label, "mode:" + id)
      appearance.addItem(item)
      modes[id] = item
    }
    view.addItem(parent)
    parent.submenu = appearance
    view.addItem(.separator())
    view.addItem(command("切换简历结构", "toggleOutline", "1", [.command, .option]))
    view.addItem(command("切换属性面板", "toggleInspector", "2", [.command, .option]))
    view.addItem(command("放大", "zoomIn", "="))
    view.addItem(command("缩小", "zoomOut", "-"))
    view.addItem(command("适应宽度", "fitWidth", "0"))
    view.addItem(command("适应整页", "fitPage", "9"))
    view.addItem(.separator())
    view.addItem(command("预览简历", "preview", "p", [.command, .shift]))
    view.addItem(
      withTitle: "切换全屏", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f"
    ).keyEquivalentModifierMask = [.command, .control]
    let windows = group("窗口")
    windows.addItem(
      withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
    windows.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
    windows.addItem(.separator())
    windows.addItem(
      withTitle: "前置全部窗口", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: "")
    NSApp.windowsMenu = windows
    NSApp.mainMenu = main
  }
}
