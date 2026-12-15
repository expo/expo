// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// The controls in the title bar of the Mac window. The navigator toggle and the "+" menu follow the
/// traffic lights, and the inspector toggle is in the top right corner. A project in front adds its
/// controls between them, and the tabs of the open inspector. Device Only has a short title bar with
/// the title and three controls that show an icon only, so that they fit in the width of a phone.
///
/// The title bar takes every click, so each control in it is a toolbar item. AppKit places the items.
final class MacWindowToolbar: NSObject, NSToolbarDelegate {
  /// Room for the title in the toolbar, from the leading edge of the toolbar.
  struct TitleSpan: Equatable {
    let minX: CGFloat
    let width: CGFloat
  }

  /// The room that the controls take in the title bar, in iOS points. AppKit places the controls and
  /// does not tell where, so these are estimates that err on the wide side. The title stays clear of them.
  private enum Metrics {
    /// The traffic lights, the navigator toggle and the "+" menu.
    static let leadingControlsWidth: CGFloat = 236
    static let projectControlsWidth: CGFloat = 380
    static let inspectorTabsWidth: CGFloat = 240
    static let inspectorToggleWidth: CGFloat = 60
    static let trafficLightsWidth: CGFloat = 104
    /// The three controls of Device Only.
    static let deviceOnlyControlsWidth: CGFloat = 170
    static let titleMargin: CGFloat = 20
    static let minimumTitleWidth: CGFloat = 60
  }

  private unowned let window: MacWindowController
  private weak var windowScene: UIWindowScene?
  private var toolbar: NSToolbar?
  private var identifiers: [NSToolbarItem.Identifier] = []
  private var items: [NSToolbarItem.Identifier: NSToolbarItem] = [:]
  private var menuStates: [NSToolbarItem.Identifier: String] = [:]
  private var isInstallScheduled = false

  init(window: MacWindowController) {
    self.window = window
    super.init()
  }

  func install(in windowScene: UIWindowScene) {
    self.windowScene = windowScene
    installToolbar()
  }

  /// Shows the items that the state of the window asks for, with their titles and their menus.
  func update() {
    guard neededIdentifiers == identifiers else {
      scheduleInstall()
      return
    }
    items.values.forEach(refresh)
  }

  /// Where the toolbar of `layout` has room for the title: after the leading controls or the
  /// navigator, and before the controls of the project or the trailing controls. In Device Only, it
  /// is between the traffic lights and the three controls.
  func titleSpan(in layout: MacWindowLayout) -> TitleSpan? {
    let toolbarFrame = layout.toolbarFrame
    let minX: CGFloat
    var maxX: CGFloat
    if window.isDeviceOnly {
      minX = layout.sceneBounds.minX + Metrics.trafficLightsWidth
      maxX = layout.sceneBounds.maxX - Metrics.deviceOnlyControlsWidth
    } else {
      let leadingControlsMaxX = layout.sceneBounds.minX + Metrics.leadingControlsWidth
      var trailingControlsMinX = layout.sceneBounds.maxX - Metrics.inspectorToggleWidth
      if neededIdentifiers.contains(.inspectorTabs) {
        trailingControlsMinX -= Metrics.inspectorTabsWidth
      }
      minX = max(toolbarFrame.minX + Metrics.titleMargin, leadingControlsMaxX)
      maxX = min(toolbarFrame.maxX, trailingControlsMinX)
      if window.isProjectInFront {
        // Flexible spaces centre the controls of the project between the controls at the two edges.
        maxX = min(maxX, (leadingControlsMaxX + trailingControlsMinX - Metrics.projectControlsWidth) / 2)
      }
    }
    let width = maxX - Metrics.titleMargin - minX
    guard width >= Metrics.minimumTitleWidth else {
      return nil
    }
    return TitleSpan(minX: minX - toolbarFrame.minX, width: width)
  }

  private var neededIdentifiers: [NSToolbarItem.Identifier] {
    guard !window.isDeviceOnly else {
      return [.flexibleSpace, .reload, .deviceSizeIcon, .fullWindow]
    }
    var identifiers: [NSToolbarItem.Identifier] = [.navigator, .add, .flexibleSpace]
    if window.isProjectInFront {
      identifiers += [.reload, .deviceSize, .zoom, .deviceOnly, .flexibleSpace]
      if window.showsInspector {
        identifiers.append(.inspectorTabs)
      }
    }
    identifiers.append(.inspector)
    return identifiers
  }

  /// Replaces the toolbar after the current event. A click on an item can change the set of items,
  /// and AppKit still uses the clicked item while its action runs.
  private func scheduleInstall() {
    guard !isInstallScheduled else {
      return
    }
    isInstallScheduled = true
    DispatchQueue.main.async { [self] in
      isInstallScheduled = false
      if neededIdentifiers != identifiers {
        installToolbar()
      }
    }
  }

  private func installToolbar() {
    guard let titlebar = windowScene?.titlebar else {
      return
    }
    identifiers = neededIdentifiers
    items = [:]
    menuStates = [:]
    // AppKit keeps toolbars that share an identifier in step, so each set of items has its own.
    let toolbar = NSToolbar(identifier: "EXMacWindow." + identifiers.map(\.rawValue).joined(separator: "."))
    toolbar.delegate = self
    toolbar.displayMode = .iconOnly
    toolbar.allowsUserCustomization = false
    self.toolbar = toolbar
    // The toolbar background of the backdrop draws the title, where the centre column starts and in
    // the room that the controls leave. A title of the title bar takes its room first, and the
    // controls of Device Only then go into the overflow menu. Device Only has the least height that
    // holds controls.
    titlebar.titleVisibility = .hidden
    titlebar.toolbarStyle = window.isDeviceOnly ? .unifiedCompact : .unified
    titlebar.separatorStyle = .none
    titlebar.toolbar = toolbar
  }

  // MARK: - NSToolbarDelegate

  func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    return identifiers
  }

  func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    return identifiers
  }

  func toolbar(
    _ toolbar: NSToolbar,
    itemForItemIdentifier itemIdentifier: NSToolbarItem.Identifier,
    willBeInsertedIntoToolbar flag: Bool
  ) -> NSToolbarItem? {
    guard let item = makeItem(itemIdentifier) else {
      return nil
    }
    if flag && toolbar === self.toolbar {
      items[itemIdentifier] = item
      menuStates[itemIdentifier] = nil
    }
    refresh(item)
    return item
  }

  // MARK: - Items

  private func makeItem(_ identifier: NSToolbarItem.Identifier) -> NSToolbarItem? {
    switch identifier {
    case .navigator:
      let item = button(identifier, label: "Navigator", image: "sidebar.left", action: #selector(toggleNavigator(_:)))
      item.isNavigational = true
      return item
    case .add:
      let item = menuButton(identifier, label: "Open a Project")
      item.image = UIImage(systemName: "plus")
      item.showsIndicator = false
      item.isNavigational = true
      item.itemMenu = UIMenu(children: [
        UIAction(title: "Enter URL…") { [window] _ in
          MainActor.assumeIsolated {
            window.enterURL()
          }
        },
        UIAction(title: "Open Folder…") { _ in
          LocalProjectController.shared.chooseFolder()
        }
      ])
      return item
    case .reload:
      return button(identifier, label: "Reload", image: "arrow.clockwise", action: #selector(reload(_:)))
    case .deviceSize:
      return menuButton(identifier, label: "Device Size")
    case .deviceSizeIcon:
      let item = menuButton(identifier, label: "Device Size")
      item.image = UIImage(systemName: "iphone")
      item.showsIndicator = false
      return item
    case .zoom:
      let item = menuButton(identifier, label: "Zoom")
      // The Free size has no zoom, so the state of the window enables the item.
      item.autovalidates = false
      return item
    case .deviceOnly:
      let item = button(
        identifier,
        label: "Device Only",
        image: "arrow.down.right.and.arrow.up.left",
        action: #selector(toggleDeviceOnly(_:))
      )
      // The Free size and a device larger than the display have no Device Only.
      item.autovalidates = false
      return item
    case .fullWindow:
      return button(
        identifier,
        label: "Show Full Window",
        image: "arrow.up.left.and.arrow.down.right",
        action: #selector(toggleDeviceOnly(_:))
      )
    case .inspectorTabs:
      let item = NSToolbarItemGroup(
        itemIdentifier: identifier,
        titles: MacWindowController.InspectorTab.allCases.map(\.title),
        selectionMode: .selectOne,
        labels: nil,
        target: self,
        action: #selector(selectInspectorTab(_:))
      )
      item.controlRepresentation = .expanded
      return item
    case .inspector:
      return button(identifier, label: "Inspector", image: "sidebar.right", action: #selector(toggleInspector(_:)))
    default:
      return nil
    }
  }

  private func button(
    _ identifier: NSToolbarItem.Identifier,
    label: String,
    image: String,
    action: Selector
  ) -> NSToolbarItem {
    let item = NSToolbarItem(itemIdentifier: identifier)
    item.label = label
    item.toolTip = label
    item.image = UIImage(systemName: image)
    item.target = self
    item.action = action
    return item
  }

  private func menuButton(_ identifier: NSToolbarItem.Identifier, label: String) -> NSMenuToolbarItem {
    let item = NSMenuToolbarItem(itemIdentifier: identifier)
    item.label = label
    item.toolTip = label
    return item
  }

  private func refresh(_ item: NSToolbarItem) {
    switch item.itemIdentifier {
    case .navigator:
      item.toolTip = window.showsNavigator ? "Hide Navigator" : "Show Navigator"
    case .deviceSize, .deviceSizeIcon:
      let name = window.devicePreset?.name ?? "Free"
      if item.itemIdentifier == .deviceSize {
        item.title = name
      } else {
        item.toolTip = "Device Size: \(name)"
      }
      let titles = DevicePreset.allCases.map(window.menuTitle(for:))
      setMenu(of: item, state: "\(name) \(titles) \(window.otherPosture != nil) \(window.isDeviceOnly)") {
        deviceSizeMenu(titles: titles)
      }
    case .zoom:
      item.title = window.zoomTitle
      item.isEnabled = window.devicePreset != nil
      let zoomMode = window.effectiveZoomMode
      setMenu(of: item, state: "\(zoomMode) \(window.canShowActualSize)") {
        zoomMenu(zoomMode: zoomMode)
      }
    case .deviceOnly:
      item.isEnabled = window.canShowDeviceOnly
    case .inspectorTabs:
      let index = MacWindowController.InspectorTab.allCases.firstIndex(of: window.inspectorTab) ?? 0
      (item as? NSToolbarItemGroup)?.selectedIndex = index
    case .inspector:
      item.toolTip = window.showsInspector ? "Hide Inspector" : "Show Inspector"
    default:
      break
    }
  }

  /// Gives a pop-up its menu again only after `state`, which names all that the menu shows, changed.
  /// A layout refreshes the items many times a second while the window changes its size.
  private func setMenu(of item: NSToolbarItem, state: String, _ menu: () -> UIMenu) {
    guard let item = item as? NSMenuToolbarItem, menuStates[item.itemIdentifier] != state else {
      return
    }
    item.itemMenu = menu()
    if items[item.itemIdentifier] === item {
      menuStates[item.itemIdentifier] = state
    }
  }

  private func deviceSizeMenu(titles: [String]) -> UIMenu {
    let chosenPreset = window.devicePreset
    let presets = zip(DevicePreset.allCases, titles).map { devicePreset, title in
      UIAction(
        title: title,
        attributes: window.isAvailable(devicePreset) ? [] : .disabled,
        state: devicePreset == chosenPreset ? .on : .off
      ) { [window] _ in
        window.select(devicePreset)
      }
    }
    let free = UIAction(
      title: "Free",
      attributes: window.isDeviceOnly ? .disabled : [],
      state: chosenPreset == nil ? .on : .off
    ) { [window] _ in
      window.select(nil)
    }
    var sections = [
      UIMenu(options: .displayInline, children: presets),
      UIMenu(options: .displayInline, children: [free])
    ]
    if chosenPreset?.otherPosture != nil {
      let fold = UIAction(title: "Fold / Unfold", attributes: window.otherPosture == nil ? .disabled : []) { [window] _ in
        window.toggleFold()
      }
      sections.append(UIMenu(options: .displayInline, children: [fold]))
    }
    return UIMenu(children: sections)
  }

  private func zoomMenu(zoomMode: MacWindowController.ZoomMode) -> UIMenu {
    return UIMenu(children: [
      UIAction(title: "Zoom to Fit", state: zoomMode == .fit ? .on : .off) { [window] _ in
        window.select(MacWindowController.ZoomMode.fit)
      },
      UIAction(
        title: "Actual Size",
        attributes: window.canShowActualSize ? [] : .disabled,
        state: zoomMode == .actualSize ? .on : .off
      ) { [window] _ in
        window.select(MacWindowController.ZoomMode.actualSize)
      }
    ])
  }

  // MARK: - Actions

  @objc private func toggleNavigator(_ sender: Any?) {
    window.showsNavigator.toggle()
  }

  @objc private func toggleInspector(_ sender: Any?) {
    window.showsInspector.toggle()
  }

  @objc private func selectInspectorTab(_ sender: NSToolbarItemGroup) {
    let tabs = MacWindowController.InspectorTab.allCases
    if tabs.indices.contains(sender.selectedIndex) {
      window.inspectorTab = tabs[sender.selectedIndex]
    }
  }

  @objc private func toggleDeviceOnly(_ sender: Any?) {
    window.toggleDeviceOnly()
  }

  @objc private func reload(_ sender: Any?) {
    EXKernel.sharedInstance().reloadVisibleApp()
  }
}

private extension NSToolbarItem.Identifier {
  static let navigator = NSToolbarItem.Identifier("EXNavigator")
  static let add = NSToolbarItem.Identifier("EXAdd")
  static let reload = NSToolbarItem.Identifier("EXReload")
  static let deviceSize = NSToolbarItem.Identifier("EXDeviceSize")
  /// The Device Size pop-up of Device Only, which shows an icon in place of the name of the size.
  static let deviceSizeIcon = NSToolbarItem.Identifier("EXDeviceSizeIcon")
  static let zoom = NSToolbarItem.Identifier("EXZoom")
  static let deviceOnly = NSToolbarItem.Identifier("EXDeviceOnly")
  static let fullWindow = NSToolbarItem.Identifier("EXFullWindow")
  static let inspectorTabs = NSToolbarItem.Identifier("EXInspectorTabs")
  static let inspector = NSToolbarItem.Identifier("EXInspector")
}

/// The part of the toolbar below its controls: the background, the title, and the line under it.
struct MacToolbarBackground: View {
  @ObservedObject private var window = MacWindowController.shared

  var body: some View {
    ZStack(alignment: .leading) {
      Color.expoSystemBackground
      if let titleSpan = window.titleSpan {
        Text(window.title)
          // The short title bar of Device Only has little room, at the width of a phone.
          .font(window.isDeviceOnly ? .subheadline.weight(.semibold) : .headline)
          .lineLimit(1)
          .truncationMode(.tail)
          .frame(width: titleSpan.width, alignment: .leading)
          .padding(.leading, titleSpan.minX)
      }
    }
    .overlay(alignment: .bottom) {
      Divider()
    }
    .ignoresSafeArea()
  }
}
#endif
