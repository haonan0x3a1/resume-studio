import AppKit

let accent = NSColor(srgbRed: 0.035, green: 0.465, blue: 0.38, alpha: 1)

@MainActor private final class NavButton: NSButton {
  let key: String
  let badge = NSTextField(labelWithString: "")
  private var tracking: NSTrackingArea?
  private var hovering = false { didSet { needsDisplay = true } }
  var selected = false { didSet { refresh() } }

  init(_ key: String, _ label: String, _ symbol: String, owner: Desktop) {
    self.key = key
    super.init(frame: .zero)
    identifier = .init(key)
    target = owner
    action = #selector(Desktop.navigate(_:))
    isBordered = false
    alignment = .left
    title = "  " + label
    setAccessibilityLabel(label)
    font = NSFont.systemFont(ofSize: 14, weight: .medium)
    imagePosition = .imageLeading
    image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)?
      .withSymbolConfiguration(.init(pointSize: 16, weight: .medium))
    imageScaling = .scaleProportionallyDown
    badge.font = .monospacedDigitSystemFont(ofSize: 12, weight: .medium)
    badge.alignment = .right
    addSubview(badge)
    refresh()
  }
  required init?(coder: NSCoder) { fatalError() }
  private func refresh() {
    let dark = effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
    let tint = dark ? NSColor(srgbRed: 0.47, green: 0.90, blue: 0.78, alpha: 1) : accent
    contentTintColor = selected ? tint : .labelColor
    badge.textColor = selected ? tint : .secondaryLabelColor
    setAccessibilityValue(selected ? 1 : 0)
    needsDisplay = true
  }
  override func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    refresh()
  }
  override func updateTrackingAreas() {
    if let tracking { removeTrackingArea(tracking) }
    let area = NSTrackingArea(
      rect: .zero, options: [.activeInKeyWindow, .mouseEnteredAndExited, .inVisibleRect],
      owner: self, userInfo: nil)
    addTrackingArea(area)
    tracking = area
    super.updateTrackingAreas()
  }
  override func mouseEntered(with event: NSEvent) { hovering = true }
  override func mouseExited(with event: NSEvent) { hovering = false }
  override func layout() {
    super.layout()
    badge.frame = NSRect(x: bounds.width - 52, y: (bounds.height - 18) / 2, width: 38, height: 18)
  }
  override func draw(_ dirtyRect: NSRect) {
    let path = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 12, yRadius: 12)
    if selected {
      (contentTintColor ?? accent).withAlphaComponent(hovering ? 0.21 : 0.14).setFill()
      path.fill()
      if NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast {
        NSColor.labelColor.setStroke()
        path.stroke()
      }
    } else if hovering && isEnabled {
      NSColor.labelColor.withAlphaComponent(0.065).setFill()
      path.fill()
    }
    cell?.draw(withFrame: bounds.insetBy(dx: 14, dy: 0), in: self)
  }
}

@MainActor final class Sidebar: NSView {
  static let entries = [
    ("all", "我的简历", "doc.text"), ("favorites", "我的收藏", "star"), ("archive", "已归档", "archivebox"),
    ("library", "经历库", "books.vertical"), ("templates", "模板库", "square.grid.2x2"),
    ("history", "历史版本", "clock.arrow.circlepath"),
    ("trash", "回收站", "trash"), ("settings", "设置", "gearshape"),
  ]
  private var controls = [NavButton]()
  private let panel = NSView(frame: .init(x: 0, y: 0, width: 215, height: 600))
  let outline: Outline
  private let brand = NSTextField(labelWithString: "Resume Studio")
  private let icon = NSImageView()
  private let resources = NSTextField(labelWithString: "资源")
  private let storage = NSButton()
  private var material: NSView?
  private var glass: Bool?
  private var solid = false
  override var isFlipped: Bool { true }

  init(owner: Desktop) {
    outline = Outline(owner: owner)
    super.init(frame: .init(x: 0, y: 0, width: 235, height: 620))
    panel.addSubview(outline)
    outline.isHidden = true
    brand.font = .systemFont(ofSize: 17, weight: .semibold)
    icon.image = NSApp.applicationIconImage
    resources.font = .systemFont(ofSize: 12, weight: .medium)
    resources.textColor = .secondaryLabelColor
    storage.title = "  本地资料库"
    storage.image = NSImage(systemSymbolName: "internaldrive", accessibilityDescription: nil)
    storage.imagePosition = .imageLeading
    storage.isBordered = false
    storage.contentTintColor = .secondaryLabelColor
    storage.font = .systemFont(ofSize: 12.5, weight: .medium)
    storage.toolTip = "在访达中打开本机资料库"
    storage.target = owner
    storage.action = #selector(Desktop.showFolder)
    for child in [brand, icon, resources, storage] as [NSView] { panel.addSubview(child) }
    for (key, label, symbol) in Self.entries {
      let button = NavButton(key, label, symbol, owner: owner)
      controls.append(button)
      panel.addSubview(button)
    }
  }
  required init?(coder: NSCoder) { fatalError() }

  func setMaterial(_ enabled: Bool) {
    if glass == enabled { return }
    glass = enabled
    panel.removeFromSuperview()
    material?.removeFromSuperview()
    solid = false
    if #available(macOS 26.0, *), enabled {
      let effect = NSGlassEffectView(frame: panel.frame)
      effect.style = .regular
      effect.cornerRadius = 22
      effect.contentView = panel
      material = effect
    } else {
      solid = true
      let fallback = NSView()
      fallback.wantsLayer = true
      fallback.layer?.cornerRadius = 20
      fallback.addSubview(panel)
      material = fallback
    }
    addSubview(material!)
    needsLayout = true
  }
  func update(_ state: Fields) {
    let inEditor = state["screen"] as? String == "editor"
    for child in panel.subviews { child.isHidden = child === outline ? !inEditor : inEditor }
    if inEditor {
      if let rows = state["outline"] as? [Fields] {
        outline.update(rows, disabled: state["modal"] as? Bool == true)
      }
      return
    }
    let active = state["tab"] as? String
    let count = state["count"] as? Int ?? 0
    storage.isEnabled = state["modal"] as? Bool != true
    for b in controls {
      b.isEnabled = storage.isEnabled
      b.selected = b.key == active
      b.badge.stringValue = b.key == "all" && count > 0 ? "\(count)" : ""
    }
  }

  override func layout() {
    super.layout()
    guard let material else { return }
    guard bounds.width > 100, bounds.height > 100 else { return }
    material.frame = bounds.insetBy(dx: 10, dy: 10)
    if solid {
      material.layer?.backgroundColor = NSColor.controlBackgroundColor.cgColor
    }
    panel.frame = material.bounds
    outline.frame = panel.bounds
    let width = panel.bounds.width
    let height = panel.bounds.height
    func frame(_ left: CGFloat, _ top: CGFloat, _ w: CGFloat, _ h: CGFloat) -> NSRect {
      NSRect(x: left, y: height - top - h, width: w, height: h)
    }
    icon.frame = frame(13, 18, 43, 43)
    brand.frame = frame(59, 28, width - 62, 25)
    resources.frame = frame(26, 222, width - 44, 20)
    storage.frame = frame(14, height - 49, width - 28, 35)
    for (i, button) in controls.enumerated() {
      let y =
        i < 3
        ? 76 + CGFloat(i) * 43
        : i < 6 ? 247 + CGFloat(i - 3) * 43 : height - 148 + CGFloat(i - 6) * 43
      button.frame = frame(11, y, width - 22, 39)
    }
  }
}

// The toolbar uses the system title bar and its own safe area. Only the
// home screen reserves space for the native navigation pane.
@MainActor final class WorkspaceView: NSView {
  let sidebar: Sidebar
  let editor: NSView
  weak var owner: Desktop?
  var editing = false
  init(owner: Desktop, editor: NSView) {
    self.editor = editor
    self.owner = owner
    sidebar = Sidebar(owner: owner)
    super.init(frame: .init(x: 0, y: 0, width: 1200, height: 760))
    addSubview(editor)
    addSubview(sidebar)
    sidebar.isHidden = true
  }
  required init?(coder: NSCoder) { fatalError() }
  override func layout() {
    super.layout()
    let width: CGFloat =
      sidebar.isHidden
      ? 0
      : (editing
        ? min(246, max(206, round(bounds.width * 0.17))) : (bounds.width < 1100 ? 220 : 235))
    sidebar.frame = NSRect(x: 0, y: 0, width: width, height: bounds.height)
    editor.frame = NSRect(
      x: width, y: 0, width: max(0, bounds.width - width), height: bounds.height)
  }
  override func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    owner?.appearanceChanged()
  }
  override func draw(_ dirtyRect: NSRect) {
    let dark = effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
    let canvas =
      dark
      ? NSColor(srgbRed: 0.082, green: 0.086, blue: 0.09, alpha: 1)
      : NSColor(srgbRed: 0.918, green: 0.933, blue: 0.929, alpha: 1)
    (editing ? canvas : NSColor.windowBackgroundColor).setFill()
    dirtyRect.fill()
  }
}
