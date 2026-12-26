import AppKit

private struct OutlineRow: Equatable {
  let kind, sid, title: String
  let iid: String?
  let hidden, active: Bool
  let count: Int

  init(_ data: Fields) {
    kind = data["kind"] as? String ?? ""
    title = data["title"] as? String ?? ""
    sid = data["sid"] as? String ?? ""
    iid = data["iid"] as? String
    hidden = data["hidden"] as? Bool == true
    active = data["active"] as? Bool == true
    count = data["count"] as? Int ?? 0
  }
  var action: Fields {
    let method = kind == "new" ? "section" : kind == "add" ? "add" : "jump"
    var message = ["method": method, "sid": sid]
    if let iid { message["iid"] = iid }
    return message
  }
}

// Keep table rows keyed by document IDs. Only labels, counts and selection
// cross the bridge. The editor remains the single owner of edits and undo.
@MainActor final class Outline: NSView, NSTableViewDataSource, NSTableViewDelegate {
  private weak var owner: Desktop?
  private let caption = NSTextField(labelWithString: "简历结构")
  private let plus = NSButton()
  private let library = NSButton()
  private let scroll = NSScrollView()
  let table = NSTableView()
  private var rows = [OutlineRow]()
  private let dragType = NSPasteboard.PasteboardType("app.resumestudio.local-row")

  init(owner: Desktop) {
    self.owner = owner
    super.init(frame: NSRect(x: 0, y: 0, width: 200, height: 600))
    caption.font = .systemFont(ofSize: 14, weight: .semibold)
    plus.image = NSImage(systemSymbolName: "plus", accessibilityDescription: "添加栏目")
    plus.imagePosition = .imageOnly
    plus.isBordered = false
    plus.toolTip = "添加栏目"
    plus.target = self
    plus.action = #selector(addSection)
    library.title = "从经历库插入"
    library.image = NSImage(systemSymbolName: "books.vertical", accessibilityDescription: nil)
    library.imagePosition = .imageLeading
    library.bezelStyle = .rounded
    library.target = self
    library.action = #selector(insert)
    let column = NSTableColumn(identifier: .init("name"))
    column.resizingMask = [.autoresizingMask]
    table.addTableColumn(column)
    table.headerView = nil
    table.style = .plain
    table.rowHeight = 38
    table.intercellSpacing = .init(width: 0, height: 3)
    table.selectionHighlightStyle = .none
    table.backgroundColor = .clear
    table.columnAutoresizingStyle = .lastColumnOnlyAutoresizingStyle
    table.allowsMultipleSelection = false
    table.delegate = self
    table.dataSource = self
    table.target = self
    table.action = #selector(click)
    table.registerForDraggedTypes([dragType])
    table.setDraggingSourceOperationMask(.move, forLocal: true)
    table.setAccessibilityLabel("简历结构")
    scroll.hasVerticalScroller = true
    scroll.autohidesScrollers = true
    scroll.drawsBackground = false
    scroll.automaticallyAdjustsContentInsets = false
    scroll.documentView = table
    for subview in [caption, plus, scroll, library] as [NSView] { addSubview(subview) }
  }
  required init?(coder: NSCoder) { fatalError() }

  func update(_ fields: [Fields], disabled: Bool) {
    let next = fields.map(OutlineRow.init)
    let reset = table.isEnabled == disabled
    table.isEnabled = !disabled
    plus.isEnabled = !disabled
    library.isEnabled = !disabled
    if reset || next != rows {
      rows = next
      table.reloadData()
      if let active = rows.lastIndex(where: { $0.active }) {
        table.selectRowIndexes([active], byExtendingSelection: false)
      }
    }
  }

  override func layout() {
    super.layout()
    let w = bounds.width
    let h = bounds.height
    caption.frame = .init(x: 20, y: h - 40, width: max(0, w - 68), height: 23)
    plus.frame = .init(x: w - 49, y: h - 45, width: 34, height: 34)
    library.frame = .init(x: 11, y: 12, width: max(0, w - 22), height: 36)
    scroll.frame = .init(x: 10, y: 60, width: max(0, w - 20), height: max(0, h - 114))
    table.sizeLastColumnToFit()
  }
  @objc private func addSection() { owner?.send(["method": "section", "sid": ""]) }
  @objc private func insert() { owner?.send(["method": "library", "sid": ""]) }
  @objc private func click() {
    let row = table.clickedRow < 0 ? table.selectedRow : table.clickedRow
    guard table.isEnabled, rows.indices.contains(row) else { return }
    owner?.send(rows[row].action)
  }
  @objc private func toggle(_ button: NSButton) {
    guard table.isEnabled, rows.indices.contains(button.tag) else { return }
    owner?.send(["method": "toggle", "sid": rows[button.tag].sid])
  }

  func numberOfRows(in tableView: NSTableView) -> Int { rows.count }
  func tableView(_ tableView: NSTableView, heightOfRow row: Int) -> CGFloat {
    rows[row].kind == "entry" || rows[row].kind == "add" ? 32 : 39
  }
  func tableView(_ tableView: NSTableView, viewFor column: NSTableColumn?, row: Int) -> NSView? {
    let model = rows[row]
    let h = self.tableView(tableView, heightOfRow: row)
    let width = max(column?.width ?? 0, 100)
    let cell = NSTableCellView(frame: NSRect(x: 0, y: 0, width: width, height: h))
    let dark = effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
    let tint = dark ? NSColor(srgbRed: 0.5, green: 0.91, blue: 0.79, alpha: 1) : accent
    let section = model.kind == "section"
    let entry = model.kind == "entry"
    let profile = model.kind == "profile"
    let add = model.kind == "add" || model.kind == "new"
    let start: CGFloat = entry || model.kind == "add" ? 25 : 4
    let label = profile ? "个人信息" : model.title
    cell.toolTip = label
    cell.setAccessibilityLabel(label)
    if model.active {
      cell.wantsLayer = true
      cell.layer?.cornerRadius = 11
      cell.layer?.backgroundColor = tint.withAlphaComponent(entry ? 0.09 : 0.14).cgColor
      if NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast {
        cell.layer?.borderColor = NSColor.labelColor.cgColor
        cell.layer?.borderWidth = 1
      }
    }
    let text = NSTextField(labelWithString: label)
    text.font = .systemFont(
      ofSize: entry || add ? 12.5 : 13.5, weight: model.active ? .semibold : .medium)
    text.textColor =
      model.hidden ? .secondaryLabelColor : (model.active || add ? tint : .labelColor)
    text.lineBreakMode = .byTruncatingTail
    text.maximumNumberOfLines = 1
    let left = start + (profile ? 34 : 24)
    text.frame = .init(
      x: left, y: (h - 19) / 2, width: max(0, width - left - (section ? 54 : 7)), height: 19)
    text.autoresizingMask = [.width]
    cell.addSubview(text)
    cell.textField = text
    if profile {
      let icon = NSTextField(labelWithString: model.title)
      icon.alignment = .center
      icon.font = .systemFont(ofSize: 12, weight: .semibold)
      icon.textColor = tint
      icon.frame = .init(x: 7, y: (h - 18) / 2, width: 26, height: 18)
      let circle = NSView(frame: .init(x: 7, y: (h - 26) / 2, width: 26, height: 26))
      circle.wantsLayer = true
      circle.layer?.backgroundColor = NSColor.controlBackgroundColor.cgColor
      circle.layer?.cornerRadius = 13
      cell.addSubview(circle)
      cell.addSubview(icon)
    } else {
      let icon = NSImageView(frame: .init(x: start + 4, y: (h - 15) / 2, width: 15, height: 15))
      icon.image = NSImage(
        systemSymbolName: add ? "plus" : "line.3.horizontal",
        accessibilityDescription: add ? nil : "可拖动排序")
      icon.contentTintColor = add ? tint : .tertiaryLabelColor
      cell.addSubview(icon)
    }
    if section {
      let count = NSTextField(labelWithString: String(model.count))
      count.alignment = .right
      count.font = .monospacedDigitSystemFont(ofSize: 11, weight: .regular)
      count.textColor = .secondaryLabelColor
      count.frame = .init(x: width - 55, y: (h - 16) / 2, width: 24, height: 16)
      count.autoresizingMask = [.minXMargin]
      cell.addSubview(count)
      let eye = NSButton(frame: .init(x: width - 30, y: (h - 28) / 2, width: 28, height: 28))
      eye.isBordered = false
      eye.target = self
      eye.action = #selector(toggle(_:))
      eye.imagePosition = .imageOnly
      eye.toolTip = (model.hidden ? "显示" : "隐藏") + label
      eye.image = NSImage(
        systemSymbolName: model.hidden ? "eye.slash" : "eye", accessibilityDescription: eye.toolTip)?
        .withSymbolConfiguration(.init(pointSize: 11, weight: .regular))
      eye.contentTintColor = model.hidden ? tint : .secondaryLabelColor
      eye.autoresizingMask = [.minXMargin]
      eye.isEnabled = table.isEnabled
      eye.tag = row
      cell.addSubview(eye)
    }
    return cell
  }

  func tableView(_ tableView: NSTableView, pasteboardWriterForRow row: Int) -> NSPasteboardWriting?
  {
    guard table.isEnabled, ["entry", "section"].contains(rows[row].kind) else { return nil }
    let payload = NSPasteboardItem()
    payload.setString(String(row), forType: dragType)
    return payload
  }
  func move(from: Int, to: Int) -> Fields? {
    guard table.isEnabled, rows.indices.contains(from), rows.indices.contains(to), from != to else {
      return nil
    }
    let source = rows[from]
    let dest = rows[to]
    guard source.kind == dest.kind,
      source.kind == "section" || (source.kind == "entry" && source.sid == dest.sid)
    else { return nil }
    return source.action.merging(["method": "move", "to": dest.iid ?? dest.sid]) { _, new in new }
  }
  private func move(_ info: NSDraggingInfo, row: Int) -> Fields? {
    guard info.draggingSource as? NSTableView === table,
      let text = info.draggingPasteboard.string(forType: dragType), let from = Int(text)
    else { return nil }
    return move(from: from, to: row)
  }
  func tableView(
    _ tableView: NSTableView, validateDrop info: NSDraggingInfo, proposedRow row: Int,
    proposedDropOperation operation: NSTableView.DropOperation
  ) -> NSDragOperation {
    let hit = table.row(at: table.convert(info.draggingLocation, from: nil))
    guard move(info, row: hit) != nil else { return [] }
    table.setDropRow(hit, dropOperation: .on)
    return .move
  }
  func tableView(
    _ tableView: NSTableView, acceptDrop info: NSDraggingInfo, row: Int,
    dropOperation: NSTableView.DropOperation
  ) -> Bool {
    guard let action = move(info, row: row) else { return false }
    owner?.send(action)
    return true
  }
}
