// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// The controls in the title bar of the Mac window. The navigator toggle and the "+" menu are at the
/// trailing edge of the head of the open navigator, or follow the traffic lights, and the tabs of the
/// inspector are in the top right corner. A project in front adds its controls between them, in
/// groups: Reload, the Device Size menu, the zoom, and Device Only. Each control shows an icon, and
/// its tooltip gives its value. An empty item fills the head of each open pane beside its controls,
/// so that those controls end where the pane ends, and the controls of the project stay between the
/// panes.
/// Device Only has a short title bar with the title and three controls, so that they fit in the
/// width of a phone.
///
/// The title bar takes every click, so each control in it is a toolbar item. AppKit places the items.
final class MacWindowToolbar: NSObject, NSToolbarDelegate {
  /// Room for the title in the toolbar, from the leading edge of the toolbar.
  struct TitleSpan: Equatable {
    let minX: CGFloat
    let width: CGFloat
  }

  /// The room that the controls take in the title bar. AppKit places the controls and does not tell
  /// where. The widths in iOS points are estimates that err on the wide side; the title stays clear of
  /// them. The widths in Mac points are measured.
  private enum Metrics {
    /// The traffic lights, the navigator toggle and the "+" menu.
    static let leadingControlsWidth: CGFloat = 236
    /// The controls of a project while the window has no measured width for them.
    static let projectControlsWidth: CGFloat = 400
    /// The three tabs of the inspector with a project in front, and the two tabs of Home.
    static let inspectorTabsWidth: CGFloat = 190
    static let homeInspectorTabsWidth: CGFloat = 140
    static let trafficLightsWidth: CGFloat = 104
    /// The three controls of Device Only.
    static let deviceOnlyControlsWidth: CGFloat = 170
    static let titleMargin: CGFloat = 20
    static let minimumTitleWidth: CGFloat = 60
    /// What the leading controls and the three tabs of the inspector take beside a gap, with the
    /// margin at the edge of the pane, in Mac points. Measured on macOS 27.2, not estimated: the gap
    /// is the rest of the head of a pane.
    static let leadingControlsMacWidth: CGFloat = 177
    static let inspectorTabsMacWidth: CGFloat = 131
  }

  private unowned let window: MacWindowController
  private weak var windowScene: UIWindowScene?
  private var toolbar: NSToolbar?
  private var identifiers: [NSToolbarItem.Identifier] = []
  private var items: [NSToolbarItem.Identifier: NSToolbarItem] = [:]
  private var itemStates: [NSToolbarItem.Identifier: String] = [:]
  private var isChangeScheduled = false
  /// The room that the controls of a project take, in Mac points: from the leading edge of Reload to
  /// the trailing edge of Device Only, and a space at each side. `nil` until AppKit has shown all of them, and again when one is in the overflow menu at that width.
  private var measuredProjectControlsMacWidth: CGFloat?
  private var isMeasurementScheduled = false
  private var visibilityObservations: [NSKeyValueObservation] = []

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
      scheduleChange()
      return
    }
    if !gapChanges.isEmpty {
      scheduleChange()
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
      let trailingControlsMinX = layout.sceneBounds.maxX
        - (window.isProjectInFront ? Metrics.inspectorTabsWidth : Metrics.homeInspectorTabsWidth)
      minX = max(toolbarFrame.minX + Metrics.titleMargin, leadingControlsMaxX)
      maxX = min(toolbarFrame.maxX, trailingControlsMinX)
      if window.isProjectInFront {
        // Flexible spaces centre the controls of the project in the room that the open panes and
        // the controls at the two edges leave.
        let controlsMinX = max(toolbarFrame.minX, leadingControlsMaxX)
        maxX = min(maxX, (controlsMinX + maxX - projectControlsMacWidth / window.interfaceScale) / 2)
      }
    }
    let width = maxX - Metrics.titleMargin - minX
    guard width >= Metrics.minimumTitleWidth else {
      return nil
    }
    return TitleSpan(minX: minX - toolbarFrame.minX, width: width)
  }

  /// The least width of the scene of `layout` whose toolbar has room for all its items. A narrower
  /// window puts the last items of the toolbar into a menu.
  func minimumSceneWidth(in layout: MacWindowLayout) -> CGFloat {
    guard window.isProjectInFront else {
      return layout.minimumSceneWidth(
        projectControlsMacWidth: 0,
        leadingControlsWidth: Metrics.leadingControlsWidth,
        trailingControlsWidth: Metrics.homeInspectorTabsWidth,
        interfaceScale: window.interfaceScale
      )
    }
    return layout.minimumSceneWidth(
      projectControlsMacWidth: projectControlsMacWidth,
      leadingControlsWidth: Metrics.leadingControlsWidth,
      trailingControlsWidth: Metrics.inspectorTabsWidth,
      interfaceScale: window.interfaceScale
    )
  }

  private var projectControlsMacWidth: CGFloat {
    return measuredProjectControlsMacWidth ?? Metrics.projectControlsWidth * window.interfaceScale
  }

  private var neededIdentifiers: [NSToolbarItem.Identifier] {
    guard !window.isDeviceOnly else {
      return [.flexibleSpace, .reload, .deviceSize, .fullWindow]
    }
    // A gap fills the head of an open pane, so that the navigator toggle and the "+" menu end where
    // the navigator ends.
    guard window.isProjectInFront else {
      return [.navigatorGap, .navigator, .add, .flexibleSpace, .homeInspectorTabs]
    }
    // AppKit centres the controls of a project between the items beside them, which end where the
    // open panes end, and draws buttons that follow each other in one capsule, so spaces part the groups.
    return [
      .navigatorGap, .navigator, .add, .flexibleSpace,
      .reload, .space, .deviceSize, .space, .zoomOut, .zoomIn, .zoom, .space, .deviceOnly,
      .flexibleSpace, .inspectorGap, .inspectorTabs
    ]
  }

  /// Whether the toolbar shows an item of `identifiers` now. The gap of a pane shows while the pane
  /// is open.
  private func shows(_ identifier: NSToolbarItem.Identifier) -> Bool {
    switch identifier {
    case .navigatorGap:
      return window.showsNavigator
    case .inspectorGap:
      return window.showsInspector
    default:
      return true
    }
  }

  /// Adds the gap of a pane that opened and removes the gap of a pane that closed, in place. A gap
  /// without width would still take room in the title bar.
  private func showGapsOfOpenPanes() {
    guard let toolbar else {
      return
    }
    for change in gapChanges {
      switch change {
      case let .insert(identifier, position):
        toolbar.insertItem(withItemIdentifier: identifier, at: position)
      case let .remove(position):
        items[toolbar.items[position].itemIdentifier] = nil
        toolbar.removeItem(at: position)
      }
    }
  }

  private var gapChanges: [MacWindowLayout.ToolbarChange<NSToolbarItem.Identifier>] {
    return MacWindowLayout.toolbarGapChanges(
      from: toolbar?.items.map(\.itemIdentifier) ?? [],
      to: identifiers.filter(shows),
      gaps: [.navigatorGap, .inspectorGap]
    )
  }

  /// Replaces the toolbar, or shows the gaps of the open panes, after the current event. A click on
  /// an item can change the set of items, and AppKit still uses the clicked item while its action
  /// runs. A gap inserted during a layout leaves the item beside it 4 pt narrower until AppKit lays
  /// out the toolbar again.
  private func scheduleChange() {
    guard !isChangeScheduled else {
      return
    }
    isChangeScheduled = true
    DispatchQueue.main.async { [self] in
      isChangeScheduled = false
      if neededIdentifiers != identifiers {
        installToolbar()
      } else {
        showGapsOfOpenPanes()
      }
    }
  }

  private func installToolbar() {
    guard let titlebar = windowScene?.titlebar else {
      return
    }
    identifiers = neededIdentifiers
    items = [:]
    itemStates = [:]
    visibilityObservations = []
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
    return identifiers.filter(shows)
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
      itemStates[itemIdentifier] = nil
      if projectControls.contains(itemIdentifier) {
        // An item shows once AppKit has placed it in the toolbar and not in the overflow menu.
        visibilityObservations.append(item.observe(\.isVisible) { [weak self] _, _ in
          self?.scheduleMeasurement()
        })
      }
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
      let item = menuButton(identifier, label: "Device Size")
      // The short title bar of Device Only has no room for the arrow of the menu.
      item.showsIndicator = !window.isDeviceOnly
      return item
    case .zoomOut:
      let item = button(identifier, label: "Zoom Out", image: "minus.magnifyingglass", action: #selector(zoomOut(_:)))
      // The zoom has a first and a last step, so the state of the window enables the item.
      item.autovalidates = false
      return item
    case .zoomIn:
      let item = button(identifier, label: "Zoom In", image: "plus.magnifyingglass", action: #selector(zoomIn(_:)))
      item.autovalidates = false
      return item
    case .zoom:
      let item = menuButton(identifier, label: "Zoom")
      item.image = UIImage(systemName: "arrow.up.left.and.down.right.magnifyingglass")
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
    case .inspectorTabs, .homeInspectorTabs:
      let tabs = inspectorTabs(of: identifier)
      // Each icon selects on its own, so that a click on the selected icon can close the inspector.
      let item = NSToolbarItemGroup(
        itemIdentifier: identifier,
        images: tabs.map { UIImage(systemName: $0.symbolName) ?? UIImage() },
        selectionMode: .selectAny,
        labels: tabs.map(\.title),
        target: self,
        action: #selector(clickInspectorTab(_:))
      )
      item.label = "Inspector"
      item.controlRepresentation = .expanded
      for (subitem, tab) in zip(item.subitems, tabs) {
        subitem.toolTip = "\(tab.title) Inspector"
      }
      return item
    case .navigatorGap:
      let item = gap(identifier, paneWidth: MacWindowLayout.navigatorWidth, controlsMacWidth: Metrics.leadingControlsMacWidth)
      // AppKit puts the navigational items first, so the gap must be one to come before them.
      item.isNavigational = true
      return item
    case .inspectorGap:
      return gap(identifier, paneWidth: MacWindowLayout.inspectorWidth, controlsMacWidth: Metrics.inspectorTabsMacWidth)
    default:
      return nil
    }
  }

  /// An empty item that fills the head of a pane beside the controls that the title bar shows there.
  private func gap(
    _ identifier: NSToolbarItem.Identifier,
    paneWidth: CGFloat,
    controlsMacWidth: CGFloat
  ) -> NSToolbarItem {
    let view = UIView()
    view.isUserInteractionEnabled = false
    view.translatesAutoresizingMaskIntoConstraints = false
    let width = MacWindowLayout.toolbarGapWidth(
      paneWidth: paneWidth,
      controlsMacWidth: controlsMacWidth,
      interfaceScale: window.interfaceScale
    )
    // The title bar does not scale the view of an item, so the constraint is in Mac points.
    NSLayoutConstraint.activate([
      view.widthAnchor.constraint(equalToConstant: width),
      view.heightAnchor.constraint(equalToConstant: 1)
    ])
    let item = NSUIViewToolbarItem(itemIdentifier: identifier, uiView: view)
    // With a border, the gap shows as an empty capsule and is wider than its view.
    item.isBordered = false
    return item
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
    case .deviceSize:
      let name = window.devicePreset?.name ?? "Free"
      let titles = DevicePreset.allCases.map(window.menuTitle(for:))
      refresh(item, state: "\(name) \(titles) \(window.otherPosture != nil) \(window.isDeviceOnly)") {
        item.image = UIImage(systemName: window.devicePreset?.symbolName ?? DevicePreset.freeSymbolName)
        item.toolTip = "Device Size: \(name)"
        (item as? NSMenuToolbarItem)?.itemMenu = deviceSizeMenu(titles: titles)
        // The icons of the sizes have different widths.
        scheduleMeasurement()
      }
    case .zoomOut:
      item.isEnabled = window.canZoomOut
    case .zoomIn:
      item.isEnabled = window.canZoomIn
    case .zoom:
      item.isEnabled = window.devicePreset != nil
      let toolTip = "Zoom: \(window.zoomTitle)"
      if item.toolTip != toolTip {
        item.toolTip = toolTip
      }
      let heldScale = window.heldZoomScale
      let largestStep = window.largestZoomStep
      refresh(item, state: "\(String(describing: heldScale)) \(String(describing: largestStep))") {
        (item as? NSMenuToolbarItem)?.itemMenu = zoomMenu(heldScale: heldScale, largestStep: largestStep)
      }
    case .deviceOnly:
      item.isEnabled = window.canShowDeviceOnly
    case .inspectorTabs, .homeInspectorTabs:
      guard let group = item as? NSToolbarItemGroup else {
        break
      }
      let selectedTab = window.selectedInspectorTab
      for (index, tab) in inspectorTabs(of: item.itemIdentifier).enumerated()
      where group.isSelected(at: index) != (tab == selectedTab) {
        group.setSelected(tab == selectedTab, at: index)
      }
    default:
      break
    }
  }

  /// Runs `apply` for an item only after `state`, which names all that `apply` shows, changed. A
  /// layout refreshes the items many times a second while the window changes its size.
  private func refresh(_ item: NSToolbarItem, state: String, _ apply: () -> Void) {
    guard itemStates[item.itemIdentifier] != state else {
      return
    }
    apply()
    if items[item.itemIdentifier] === item {
      itemStates[item.itemIdentifier] = state
    }
  }

  // MARK: - Measuring

  /// The controls of a project, from the first to the last.
  private var projectControls: ArraySlice<NSToolbarItem.Identifier> {
    guard let first = identifiers.firstIndex(of: .reload), let last = identifiers.firstIndex(of: .deviceOnly) else {
      return []
    }
    return identifiers[first...last]
  }

  /// Measures the controls of a project after AppKit has placed them.
  private func scheduleMeasurement() {
    guard !isMeasurementScheduled else {
      return
    }
    isMeasurementScheduled = true
    DispatchQueue.main.async { [self] in
      isMeasurementScheduled = false
      measureProjectControls()
    }
  }

  private func measureProjectControls() {
    let controls = projectControls.filter { $0 != .space }.compactMap { items[$0] }
    guard controls.count > 1, let appKitWindow else {
      return
    }
    // AppKit lays out the toolbar for a new icon in its next layout of the window, which can come
    // after this measurement.
    if appKitWindow.responds(to: NSSelectorFromString("layoutIfNeeded")) {
      appKitWindow.perform(NSSelectorFromString("layoutIfNeeded"))
    }
    guard controls.allSatisfy(\.isVisible) else {
      // A control in the overflow menu of a window as wide as the measured controls ask for means
      // that they grew, and the toolbar has no room to measure them. The estimate makes the room.
      if measuredProjectControlsMacWidth != nil && isAtLeastItsMinimumWidth {
        measuredProjectControlsMacWidth = nil
        window.projectControlsDidResize()
      }
      return
    }
    let frames = itemFrames(in: appKitWindow)
    guard
      let firstFrame = frames[controls[0].label],
      let secondFrame = frames[controls[1].label],
      let lastFrame = frames[controls[controls.count - 1].label]
    else {
      logFallback("no frame for a control of a project")
      return
    }
    // A space parts the first control from the second. The flexible spaces at the two sides of the
    // controls keep at least that width.
    let spaceWidth = secondFrame.minX - firstFrame.maxX
    let width = lastFrame.maxX - firstFrame.minX + 2 * spaceWidth
    if width != measuredProjectControlsMacWidth {
      measuredProjectControlsMacWidth = width
      window.projectControlsDidResize()
    }
  }

  /// Whether the scene is as wide as the toolbar asks for. A scene on its way to a larger size is not.
  private var isAtLeastItsMinimumWidth: Bool {
    guard let sceneBounds = windowScene?.coordinateSpace.bounds else {
      return false
    }
    let layout = MacWindowLayout(
      sceneBounds: sceneBounds,
      titleBarHeight: 0,
      showsNavigator: window.showsNavigator,
      showsInspector: window.showsInspector
    )
    return sceneBounds.width.rounded(.up) >= minimumSceneWidth(in: layout).rounded(.down)
  }

  private var appKitWindow: NSObject? {
    let application = MacWindowController.appKitValue("sharedApplication", of: NSClassFromString("NSApplication"))
    let appKitWindows = MacWindowController.appKitValue("windows", of: application as AnyObject?) as? [NSObject]
    let appKitWindow = appKitWindows?.first {
      MacWindowController.appKitValue("toolbar", of: $0) as AnyObject? === toolbar
    }
    if appKitWindow == nil {
      logFallback("no AppKit window with the toolbar")
    }
    return appKitWindow
  }

  /// The frames of the items in the toolbar, by their labels, in Mac points. AppKit does not tell
  /// where it places an item, but the accessibility element of the item has the frame of the item.
  private func itemFrames(in appKitWindow: NSObject) -> [String: CGRect] {
    let toolbarElement = Self.accessibilityChildren(of: appKitWindow).first {
      MacWindowController.appKitValue("accessibilityRole", of: $0) as? String == "AXToolbar"
    }
    guard let toolbarElement else {
      logFallback("no accessibility element for the toolbar")
      return [:]
    }
    var frames: [String: CGRect] = [:]
    for element in Self.accessibilityChildren(of: toolbarElement) {
      if let label = MacWindowController.appKitValue("accessibilityLabel", of: element) as? String,
        let frame = MacWindowController.appKitFrame("accessibilityFrame", of: element) {
        frames[label] = frame
      }
    }
    return frames
  }

  /// A failed measurement keeps the last width of the controls. A new macOS can change what the
  /// measurement reads, so a debug build tells.
  private func logFallback(_ reason: String) {
#if DEBUG
    NSLog("MacWindowToolbar: the controls of a project keep their last width: %@.", reason)
#endif
  }

  private static func accessibilityChildren(of element: NSObject) -> [NSObject] {
    return MacWindowController.appKitValue("accessibilityChildren", of: element) as? [NSObject] ?? []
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

  /// Zoom to Fit and Actual Size, then the zoom steps below the size of the device. A scale that the
  /// display has no room for is not available.
  private func zoomMenu(heldScale: CGFloat?, largestStep: CGFloat?) -> UIMenu {
    func action(_ title: String, scale: CGFloat?) -> UIAction {
      let isAvailable = scale.map { $0 <= (largestStep ?? 0) } ?? true
      return UIAction(
        title: title,
        attributes: isAvailable ? [] : .disabled,
        state: scale == heldScale ? .on : .off
      ) { [window] _ in
        window.select(zoomScale: scale)
      }
    }
    let steps = MacWindowLayout.zoomSteps.filter { $0 < 1 }.map {
      action(MacWindowLayout.zoomTitle(scale: $0, isFit: false), scale: $0)
    }
    return UIMenu(children: [
      UIMenu(options: .displayInline, children: [action("Zoom to Fit", scale: nil), action("Actual Size", scale: 1)]),
      UIMenu(options: .displayInline, children: steps)
    ])
  }

  // MARK: - Actions

  @objc private func toggleNavigator(_ sender: Any?) {
    window.showsNavigator.toggle()
  }

  private func inspectorTabs(of identifier: NSToolbarItem.Identifier) -> [MacInspectorTab] {
    return MacInspectorTabs.tabs(isProjectInFront: identifier == .inspectorTabs)
  }

  /// A click changes the selection of one icon. That icon no longer matches the tab that the window
  /// shows, which tells the tab that was clicked.
  @objc private func clickInspectorTab(_ sender: NSToolbarItemGroup) {
    let selectedTab = window.selectedInspectorTab
    let tabs = inspectorTabs(of: sender.itemIdentifier)
    if let index = tabs.indices.first(where: { sender.isSelected(at: $0) != (tabs[$0] == selectedTab) }) {
      window.clickInspectorTab(tabs[index])
    }
    refresh(sender)
  }

  @objc private func toggleDeviceOnly(_ sender: Any?) {
    window.toggleDeviceOnly()
  }

  @objc private func zoomOut(_ sender: Any?) {
    window.zoomOut()
  }

  @objc private func zoomIn(_ sender: Any?) {
    window.zoomIn()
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
  static let zoomOut = NSToolbarItem.Identifier("EXZoomOut")
  static let zoomIn = NSToolbarItem.Identifier("EXZoomIn")
  static let zoom = NSToolbarItem.Identifier("EXZoom")
  static let deviceOnly = NSToolbarItem.Identifier("EXDeviceOnly")
  static let fullWindow = NSToolbarItem.Identifier("EXFullWindow")
  static let navigatorGap = NSToolbarItem.Identifier("EXNavigatorGap")
  static let inspectorGap = NSToolbarItem.Identifier("EXInspectorGap")
  static let inspectorTabs = NSToolbarItem.Identifier("EXInspectorTabs")
  /// The tabs of the inspector on Home, which has no Developer tab.
  static let homeInspectorTabs = NSToolbarItem.Identifier("EXHomeInspectorTabs")
}

private extension DevicePreset {
  /// The icon of the Device Size menu while this size is in use.
  var symbolName: String {
    switch self {
    case .phone, .largePhone: return "iphone"
    case .tablet: return "ipad"
    case .duoFolded: return "rectangle.portrait"
    case .duoUnfolded: return "rectangle.portrait.split.2x1"
    }
  }

  static let freeSymbolName = "rectangle.dashed"
}

/// The part of the toolbar below its controls: the background, the title, and the line under it. A
/// project has a second line with its device size, its SDK and its state.
struct MacToolbarBackground: View {
  @ObservedObject private var window = MacWindowController.shared

  var body: some View {
    ZStack(alignment: .leading) {
      Color.expoSystemBackground
      if let titleSpan = window.titleSpan {
        VStack(alignment: .leading, spacing: CGFloat(1).macPoints) {
          Text(window.title)
            // The short title bar of Device Only has little room, at the width of a phone.
            .font(window.isDeviceOnly ? .mac(11.5, weight: .semibold) : .macHeadline)
          // That title bar has the height of one line.
          if let subtitle = window.subtitle, !window.isDeviceOnly {
            Text(subtitle)
              .font(.macSubheadline)
              .foregroundColor(.secondary)
          }
        }
        .lineLimit(1)
        .truncationMode(.tail)
        .frame(width: titleSpan.width, alignment: .leading)
        .padding(.leading, titleSpan.minX)
      }
    }
    .overlay(alignment: .bottom) {
      Divider()
    }
  }
}
#endif
