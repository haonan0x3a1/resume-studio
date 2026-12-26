import AppKit

// NSToolbar supplies native glass grouping, focus, hover, overflow and
// accessibility. Keep items alive during edits so zoom and typing never
// recreate the toolbar or move the controls under the pointer.
@MainActor final class Toolbar: NSObject, NSToolbarDelegate {
  typealias ID = NSToolbarItem.Identifier
  private unowned let owner: Desktop
  private var bar: NSToolbar!
  private var installed = ""
  private var ids = [ID]()
  private var items = [String: NSToolbarItem]()
  private let actions: [String: (String, String)] = [
    "new": ("新建简历", "plus"), "choose": ("导入简历", "square.and.arrow.down"),
    "home": ("返回简历库", "chevron.backward"),
    "undoDocument": ("撤销", "arrow.uturn.backward"), "redoDocument": ("重做", "arrow.uturn.forward"),
    "zoomOut": ("缩小", "minus"), "zoomIn": ("放大", "plus"), "zoom": ("缩放比例", ""),
    "history": ("历史版本", "clock.arrow.circlepath"), "version": ("保存版本", "doc.badge.plus"),
    "preview": ("预览", "eye"), "export": ("导出 PDF", "square.and.arrow.up"),
    "more": ("更多操作", "ellipsis.circle"), "search": ("搜索简历", "magnifyingglass"),
  ]
  init(owner: Desktop) { self.owner = owner }

  func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [ID] { ids }
  func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [ID] { ids }
  func toolbar(
    _ toolbar: NSToolbar, itemForItemIdentifier id: ID, willBeInsertedIntoToolbar flag: Bool
  ) -> NSToolbarItem? {
    let key = id.rawValue
    guard let (name, symbol) = actions[key] else { return nil }
    let item: NSToolbarItem
    if key == "more" || key == "zoom" {
      let menu = NSMenuToolbarItem(itemIdentifier: id)
      menu.showsIndicator = key == "zoom"
      menu.menu = key == "zoom" ? zoomMenu() : moreMenu()
      item = menu
    } else {
      item = NSToolbarItem(itemIdentifier: id)
      item.target = owner
      item.action = #selector(Desktop.action(_:))
    }
    item.isBordered = true
    item.autovalidates = false
    item.toolTip = name
    item.label = name
    if key == "home" { item.isNavigational = true }
    if ["export", "new"].contains(key) {
      item.title = name
      if #available(macOS 26.0, *) {
        item.style = .prominent
        item.backgroundTintColor = accent
      }
    } else if key != "zoom" {
      item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: name)
    }
    if ["choose", "preview", "version"].contains(key) { item.title = name }
    if key == "zoom" {
      item.title = "100%"
      item.possibleLabels = ["200%"]
    }
    items[key] = item
    return item
  }

  private func zoomMenu() -> NSMenu {
    let menu = NSMenu()
    menu.addItem(owner.command("适应宽度", "fitWidth", "0"))
    menu.addItem(owner.command("适应整页", "fitPage", "9"))
    menu.addItem(.separator())
    for n in [50, 75, 100, 125, 150, 200] {
      menu.addItem(owner.command("\(n)%", "zoom:\(Double(n)/100)"))
    }
    return menu
  }
  private func moreMenu() -> NSMenu {
    let menu = NSMenu()
    menu.addItem(owner.command("重命名简历…", "rename"))
    menu.addItem(owner.command("保存版本…", "version", "s", [.command, .shift]))
    menu.addItem(owner.command("导出可编辑简历…", "document"))
    menu.addItem(.separator())
    menu.addItem(owner.command("备份与设置…", "settings", ","))
    return menu
  }

  func update(_ state: Fields) {
    let editor = state["screen"] as? String == "editor"
    let preview = state["preview"] as? Bool == true
    let kind = editor ? (preview ? "preview" : "edit") : "home"
    let modal = state["modal"] as? Bool == true
    let window = owner.window!
    if kind != installed {
      installed = kind
      if editor {
        ids = [ID("home"), .flexibleSpace]
        if !preview { ids += [ID("undoDocument"), ID("redoDocument"), .space] }
        ids += [
          ID("zoomOut"), ID("zoom"), ID("zoomIn"), .flexibleSpace, ID("history"), ID("version"),
          .space, ID("preview"), .space, ID("export"), ID("more"),
        ]
      } else {
        ids = [.flexibleSpace, ID("search"), .space, ID("choose"), .space, ID("new")]
      }
      let next = NSToolbar(identifier: "studio-" + kind)
      next.displayMode = .iconOnly
      next.showsBaselineSeparator = false
      next.delegate = self
      next.allowsUserCustomization = false
      items.removeAll()
      window.toolbar = next
      bar = next
    }
    for item in items.values { item.isEnabled = !modal }
    if editor {
      let percent = state["zoom"] as? Int ?? 100
      let scale = state["scale"]
      let mode = scale as? String
      let selected =
        mode == "width" ? "fitWidth" : mode == "page" ? "fitPage" : "zoom:\(scale as? Double ?? 0)"
      if let zoom = items["zoom"] as? NSMenuToolbarItem {
        zoom.title = "\(percent)%"
        for option in zoom.menu.items {
          option.state = option.representedObject as? String == selected ? .on : .off
        }
      }
      items["zoomOut"]?.isEnabled = !modal && percent > 30
      items["zoomIn"]?.isEnabled = !modal && percent < 200
      items["undoDocument"]?.isEnabled = !modal && state["undo"] as? Bool == true
      items["redoDocument"]?.isEnabled = !modal && state["redo"] as? Bool == true
      items["export"]?.isEnabled = !modal && state["blocked"] as? Bool != true
      let previewLabel = preview ? "退出预览" : "预览"
      items["preview"]?.title = previewLabel
      items["preview"]?.toolTip = previewLabel
      items["preview"]?.image = NSImage(
        systemSymbolName: preview ? "xmark" : "eye", accessibilityDescription: previewLabel)
      window.title = state["title"] as? String ?? "简历"
      window.subtitle = state["saved"] as? String ?? ""
    } else {
      window.title =
        Sidebar.entries.first(where: { $0.0 == state["tab"] as? String })?.1 ?? "Resume Studio"
      window.subtitle = ""
    }
  }
}
