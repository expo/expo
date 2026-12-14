// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// Lays out the Mac window. The navigator is at the leading edge and the inspector at the trailing
/// edge. Between them, Home fills the preview, and a project takes the size, the size class and the
/// safe area of the device chosen in Window > Device Size, or fills the preview when that size is
/// Free. While a folder is open, the drawer with the dev server log shows below the preview.
@objc(EXMacWindowController)
final class MacWindowController: NSObject, ObservableObject {
  @objc static let shared = MacWindowController()

  enum InspectorTab: String, CaseIterable {
    case developer
    case settings

    var title: String {
      switch self {
      case .developer: return "Developer"
      case .settings: return "Settings"
      }
    }
  }

  enum ZoomMode: String {
    /// The device is as large as the preview has room for, and never larger than its size.
    case fit
    /// The device shows at its size, and the window grows to hold it.
    case actualSize
  }

  /// The size chosen in Window > Device Size. `nil` is Free.
  @Published private(set) var devicePreset: DevicePreset? = .phone
  /// The zoom chosen in the Zoom pop-up. See `effectiveZoomMode`.
  @Published private(set) var zoomMode: ZoomMode = .fit
  /// The scale at which the project shows now.
  @Published private(set) var zoomScale: CGFloat = 1
  @Published private(set) var isProjectInFront = false
  /// The name of the project in front. `EXRootViewController` sets it.
  @Published private(set) var projectName: String?

  @Published var showsNavigator = true {
    didSet {
      if showsNavigator != oldValue {
        update()
      }
    }
  }

  @Published var showsInspector = false {
    didSet {
      if showsInspector != oldValue {
        update()
      }
    }
  }

  /// The tab chosen in the head of the inspector. Home has no Developer tab: see `visibleInspectorTab`.
  @Published var inspectorTab: InspectorTab = .developer {
    didSet {
      if inspectorTab != oldValue {
        toolbar.update()
      }
    }
  }

  /// The section of Home that the preview shows. Settings is a tab of the inspector, not a section.
  @Published var homeTab: HomeTab = .home

  /// The view model of Home. The navigator and the inspector show its data.
  @Published private(set) var homeViewModel: HomeViewModel?

  /// The height of the title bar, which the side panes reach into.
  @Published private(set) var titleBarHeight: CGFloat = 0
  /// Where the toolbar has room for the title: its leading edge and its width, from the leading edge
  /// of the toolbar. `nil` when the controls leave no room.
  @Published private(set) var titleSpan: MacWindowToolbar.TitleSpan?

  /// Whether a project gets the drawer below it. True while a folder is open.
  var hasLogPanel = false {
    didSet {
      if hasLogPanel != oldValue {
        update()
      }
    }
  }

  /// Whether the drawer shows the log below its bar. The drawer starts collapsed. Window > Show Dev
  /// Server Logs, Show Logs of Home and the button of the bar change it, and closing the folder
  /// collapses it again.
  @Published var showsDevServerLogs = false {
    didSet {
      if showsDevServerLogs != oldValue {
        growsToHoldLogPanel = showsDevServerLogs
        update()
      }
    }
  }

  /// The height of the expanded drawer, as its top edge was dragged. The scene can give it less.
  private var chosenLogPanelHeight = LogPanel.defaultExpandedHeight
  /// The most height that the expanded drawer can take in the scene now.
  private var availableLogPanelHeight = LogPanel.defaultExpandedHeight
  /// Whether the next layout grows the window to hold the chosen height of the drawer. Only
  /// expanding the drawer grows the window, so that a window made smaller by the user stays small.
  private var growsToHoldLogPanel = false

  /// Posted when the size of `projectWindow` changes. React Native then reads `Dimensions` again.
  @objc static let projectWindowSizeDidChangeNotification = Notification.Name("EXMacProjectWindowSizeDidChange")

  /// The window that shows Home and the project. Its size is the project's `Dimensions`.
  @objc var projectWindow: UIWindow? {
    return window
  }

  private weak var window: UIWindow?
  private var backdrop: DeviceBackdropWindow?
  private var systemMinimumSize: CGSize?
  private lazy var toolbar = MacWindowToolbar(window: self)
  private var isUpdating = false
  private var needsUpdate = false

  private override init() {
    super.init()
  }

  func attach(to window: UIWindow) {
    if backdrop?.windowScene !== window.windowScene {
      // A window stays in the scene it was made for.
      backdrop?.isHidden = true
      backdrop = nil
    }
    self.window = window
    systemMinimumSize = window.windowScene?.sizeRestrictions?.minimumSize
    if let windowScene = window.windowScene {
      toolbar.install(in: windowScene)
    }
    update()
  }

  func setHomeViewModel(_ homeViewModel: HomeViewModel) {
    self.homeViewModel = homeViewModel
  }

  @objc func setProjectInFront(_ isProjectInFront: Bool) {
    guard isProjectInFront != self.isProjectInFront else {
      return
    }
    self.isProjectInFront = isProjectInFront
    update()
  }

  @objc func setProjectName(_ projectName: String?) {
    if projectName != self.projectName {
      self.projectName = projectName
    }
  }

  /// The root view controller tells when the system changes the safe area of the project's window.
  @objc func projectSafeAreaDidChange() {
    update()
  }

  func select(_ devicePreset: DevicePreset?) {
    guard devicePreset != self.devicePreset else {
      return
    }
    self.devicePreset = devicePreset
    update()
  }

  func select(_ zoomMode: ZoomMode) {
    guard zoomMode != self.zoomMode else {
      return
    }
    self.zoomMode = zoomMode
    update()
  }

  /// Folds or unfolds the device in use. The project keeps running.
  func toggleFold() {
    if let otherPosture {
      select(otherPosture)
    }
  }

  /// The posture that the device in use takes when it folds or unfolds. `nil` when the device does
  /// not fold, or when that posture is not available.
  var otherPosture: DevicePreset? {
    guard let otherPosture = devicePreset?.otherPosture, isAvailable(otherPosture) else {
      return nil
    }
    return otherPosture
  }

  /// The zoom that shows now. Actual Size needs a display with room for the window that holds the
  /// device. Without that room, the device shows at Zoom to Fit. The Free size has no zoom.
  var effectiveZoomMode: ZoomMode {
    return zoomMode == .actualSize && canShowActualSize ? .actualSize : .fit
  }

  var canShowActualSize: Bool {
    return devicePreset.map { fit(of: $0) == .fits } ?? false
  }

  /// Whether a device size can show now. Zoom to Fit shows every size. Actual Size shows the sizes
  /// that the display has room for.
  func isAvailable(_ devicePreset: DevicePreset) -> Bool {
    return zoomMode == .fit || fit(of: devicePreset) == .fits
  }

  /// The title of a device size in a menu. A size that is not available says why.
  func menuTitle(for devicePreset: DevicePreset) -> String {
    return isAvailable(devicePreset) ? devicePreset.title : devicePreset.menuTitle(for: fit(of: devicePreset))
  }

  /// The title of the Zoom pop-up: the scale of the device against its size.
  var zoomTitle: String {
    return MacWindowLayout.zoomTitle(scale: zoomScale, isFit: devicePreset != nil && effectiveZoomMode == .fit)
  }

  /// Whether the display has room for a window that shows the whole preset at its size between the
  /// open side panes, and the drawer when it shows.
  ///
  /// The expanded drawer counts with its smallest height, because it gives up height before the
  /// project does.
  func fit(of devicePreset: DevicePreset) -> DevicePreset.Fit {
    guard let usableDisplayFrame else {
      return .fits
    }
    var usableSize = usableDisplayFrame.size
    usableSize.width -= (sidePanesWidth * interfaceScale).rounded(.up)
    return devicePreset.fit(
      inDisplayOf: usableSize,
      titleBarHeight: titleBarHeight,
      logPanelHeight: minimumLogPanelHeight,
      interfaceScale: interfaceScale
    )
  }

  /// Sets the height of the expanded drawer, from a drag of its top edge.
  func setLogPanelHeight(_ height: CGFloat) {
    chosenLogPanelHeight = max(LogPanel.minimumExpandedHeight, min(height, availableLogPanelHeight)).rounded(.down)
    update()
  }

  /// The tab that the inspector shows. Home has no project to develop, so it shows Settings.
  var visibleInspectorTab: InspectorTab {
    return isProjectInFront ? inspectorTab : .settings
  }

  /// Whether the inspector shows the developer menu of the project in front.
  var showsDeveloperMenu: Bool {
    return showsInspector && visibleInspectorTab == .developer
  }

  /// Opens the inspector at a tab.
  func showInspector(at tab: InspectorTab) {
    inspectorTab = tab
    showsInspector = true
  }

  /// The title in the toolbar: the project in front, or the section of Home.
  var title: String {
    return isProjectInFront ? projectName ?? "Expo Go" : homeTab.title
  }

  /// Whether the window has the drawer now. A project always has it while a folder is open. Home has
  /// it only while it is expanded.
  private var showsLogPanel: Bool {
    return hasLogPanel && (isProjectInFront || showsDevServerLogs)
  }

  private var minimumLogPanelHeight: CGFloat {
    return showsLogPanel ? LogPanel.minimumHeight(isExpanded: showsDevServerLogs) : 0
  }

  private var sidePanesWidth: CGFloat {
    return (showsNavigator ? MacWindowLayout.navigatorWidth : 0) + (showsInspector ? MacWindowLayout.inspectorWidth : 0)
  }

  /// Lays out the window. Setting the safe area of the project calls back into this method, so a call
  /// during a layout runs after it.
  private func update() {
    guard !isUpdating else {
      needsUpdate = true
      return
    }
    isUpdating = true
    var passCount = 0
    repeat {
      needsUpdate = false
      layOut()
      passCount += 1
    } while needsUpdate && passCount < 3
    isUpdating = false
  }

  private func layOut() {
    guard let window, let windowScene = window.windowScene, let systemMinimumSize else {
      return
    }
    let sceneBounds = windowScene.coordinateSpace.bounds
    let backdrop = showBackdrop(in: windowScene)
    // The backdrop fills the scene, so it has the height of the title bar as its top safe area inset.
    let titleBarHeight = backdrop.safeAreaInsets.top
    if titleBarHeight != self.titleBarHeight {
      self.titleBarHeight = titleBarHeight
    }
    let layout = MacWindowLayout(
      sceneBounds: sceneBounds,
      titleBarHeight: titleBarHeight,
      showsNavigator: showsNavigator,
      showsInspector: showsInspector
    )
    let devicePreset = isProjectInFront ? self.devicePreset : nil
    applySizeClassAndSafeArea(of: devicePreset, to: window)

    // Zoom to Fit makes the device fit the preview, so only Actual Size keeps room for the device.
    let actualSizePreset = effectiveZoomMode == .actualSize ? devicePreset : nil
    let previewSize = actualSizePreset?.size ?? MacWindowLayout.minimumPreviewSize
    var logPanelHeight: CGFloat = 0
    if showsLogPanel {
      logPanelHeight = LogPanel.height(
        isExpanded: showsDevServerLogs,
        chosenHeight: chosenLogPanelHeight,
        sceneHeight: sceneBounds.height,
        titleBarHeight: titleBarHeight,
        projectHeight: previewSize.height
      )
      availableLogPanelHeight = sceneBounds.height - titleBarHeight - previewSize.height
    }

    let titleSpan = toolbar.titleSpan(in: layout)
    if titleSpan != self.titleSpan {
      self.titleSpan = titleSpan
    }
    backdrop.place(.toolbar, at: layout.toolbarFrame)
    backdrop.place(.navigator, at: layout.navigatorFrame)
    backdrop.place(.inspector, at: layout.inspectorFrame)
    backdrop.place(.drawer, at: showsLogPanel ? LogPanel.frame(in: layout.centerColumn, height: logPanelHeight) : nil)

    var minimumSceneSize = layout.minimumSceneSize(previewSize: previewSize, drawerHeight: minimumLogPanelHeight)
    if actualSizePreset == nil {
      minimumSceneSize.height = max(minimumSceneSize.height, systemMinimumSize.height)
    }
    var heldSceneSize = minimumSceneSize
    if growsToHoldLogPanel && showsLogPanel && actualSizePreset != nil {
      heldSceneSize.height = max(heldSceneSize.height, titleBarHeight + previewSize.height + chosenLogPanelHeight)
    }
    growsToHoldLogPanel = false
    grow(windowScene, toHold: heldSceneSize.macWindowSize(interfaceScale: interfaceScale))
    windowScene.sizeRestrictions?.minimumSize = minimumSceneSize

    let preview = layout.previewFrame(drawerHeight: logPanelHeight)
    var projectFrame = preview
    var zoomScale: CGFloat = 1
    if let actualSizePreset {
      projectFrame = actualSizePreset.frame(in: layout.centerColumn, titleBarHeight: titleBarHeight, logPanelHeight: logPanelHeight)
    } else if let devicePreset {
      projectFrame = MacWindowLayout.fitFrame(of: devicePreset.size, in: preview)
      zoomScale = MacWindowLayout.fitScale(of: devicePreset.size, in: preview)
    }
    setFrame(projectFrame, scale: zoomScale, of: window)
    if zoomScale != self.zoomScale {
      self.zoomScale = zoomScale
    }
    toolbar.update()
  }

  /// Gives the project the size class and the safe area of a device. Without a device, Home and
  /// the project have those of their window.
  ///
  /// The root view controller holds the project's view controller, which inherits both.
  private func applySizeClassAndSafeArea(of devicePreset: DevicePreset?, to window: UIWindow) {
    guard let viewController = window.rootViewController else {
      return
    }
    var safeAreaInsets = UIEdgeInsets.zero
    if let devicePreset {
      // The system can give the window a safe area of its own, for example under the title bar. The
      // device has exactly the safe area of its preset, so the window's part does not count twice.
      let systemInsets = window.safeAreaInsets
      safeAreaInsets = devicePreset.safeAreaInsets
      safeAreaInsets.top -= systemInsets.top
      safeAreaInsets.left -= systemInsets.left
      safeAreaInsets.bottom -= systemInsets.bottom
      safeAreaInsets.right -= systemInsets.right
    }
    if viewController.additionalSafeAreaInsets != safeAreaInsets {
      viewController.additionalSafeAreaInsets = safeAreaInsets
    }
    guard #available(macCatalyst 17.0, *) else {
      return
    }
    let overrides = viewController.traitOverrides
    // Reading a trait that has no override raises an exception.
    let overriddenSizeClass = overrides.contains(UITraitHorizontalSizeClass.self) ? overrides.horizontalSizeClass : nil
    guard overriddenSizeClass != devicePreset?.horizontalSizeClass else {
      return
    }
    if let horizontalSizeClass = devicePreset?.horizontalSizeClass {
      viewController.traitOverrides.horizontalSizeClass = horizontalSizeClass
    } else {
      viewController.traitOverrides.remove(UITraitHorizontalSizeClass.self)
    }
  }

  /// Places the project's window at `frame`, then scales it about its centre.
  ///
  /// The scale is a transform, so the window keeps the size of `frame` as its `bounds`: the project
  /// lays out for the device, and `Dimensions` in React Native reports the device.
  ///
  /// The system resizes a window with its scene only while the window fills the scene. The project's
  /// window never does, so it keeps the frame that it gets here.
  private func setFrame(_ frame: CGRect, scale: CGFloat, of window: UIWindow) {
    let transform = scale == 1 ? CGAffineTransform.identity : CGAffineTransform(scaleX: scale, y: scale)
    let center = CGPoint(x: frame.midX, y: frame.midY)
    if window.bounds.size != frame.size {
      // `frame` is not defined while the window has a transform.
      window.transform = .identity
      window.frame = frame
      window.transform = transform
      NotificationCenter.default.post(name: Self.projectWindowSizeDidChangeNotification, object: self)
      return
    }
    if window.center != center {
      window.center = center
    }
    if window.transform != transform {
      window.transform = transform
    }
  }

  private func showBackdrop(in windowScene: UIWindowScene) -> DeviceBackdropWindow {
    let backdrop = self.backdrop ?? DeviceBackdropWindow(windowScene: windowScene) { [weak self] in
      self?.update()
    }
    self.backdrop = backdrop
    if backdrop.isHidden {
      backdrop.frame = windowScene.coordinateSpace.bounds
      backdrop.isHidden = false
    }
    return backdrop
  }

  /// Grows the Mac window to at least `minimumSize`, in Mac points. A device size, a pane or the drawer
  /// never shrinks the window.
  private func grow(_ windowScene: UIWindowScene, toHold minimumSize: CGSize) {
    guard let usableDisplayFrame else {
      return
    }
    let frame = windowScene.effectiveGeometry.systemFrame
    let size = CGSize(
      width: min(minimumSize.width, usableDisplayFrame.width),
      height: min(minimumSize.height, usableDisplayFrame.height)
    )
    let grownFrame = frame.grown(toHold: size, inside: usableDisplayFrame)
    if grownFrame != frame {
      windowScene.requestGeometryUpdate(.Mac(systemFrame: grownFrame))
    }
  }

  /// The number of Mac points per iOS point. Mac Catalyst draws the iPad idiom at 77 % of its size.
  private var interfaceScale: CGFloat {
    return window?.traitCollection.userInterfaceIdiom == .mac ? 1 : 0.77
  }

  /// The space for windows on the display that shows the Mac window, in the coordinates of
  /// `UIWindowScene.Geometry.systemFrame`.
  ///
  /// UIKit has no API for it, so this reads `NSScreen` through the Objective-C runtime.
  private var usableDisplayFrame: CGRect? {
    let screenClass: AnyObject? = NSClassFromString("NSScreen")
    guard
      let screens = Self.appKitValue("screens", of: screenClass) as? [NSObject],
      let primaryFrame = Self.appKitFrame("frame", of: screens.first)
    else {
      return nil
    }
    // AppKit measures from the bottom of the primary display, `systemFrame` from its top.
    func systemFrame(_ key: String, of screen: NSObject?) -> CGRect? {
      return Self.appKitFrame(key, of: screen).map {
        CGRect(x: $0.minX, y: primaryFrame.height - $0.maxY, width: $0.width, height: $0.height)
      }
    }

    let windowFrame = window?.windowScene?.effectiveGeometry.systemFrame ?? .null
    let displayFrames = screens.map { systemFrame("frame", of: $0) ?? .null }
    let screen = windowFrame.indexOfDisplay(among: displayFrames).map { screens[$0] }
      ?? Self.appKitValue("mainScreen", of: screenClass) as? NSObject
    return systemFrame("visibleFrame", of: screen)
  }

  /// A property of an AppKit object, or `nil` when the object does not have that property.
  private static func appKitValue(_ key: String, of object: AnyObject?) -> Any? {
    guard let object, object.responds(to: NSSelectorFromString(key)) else {
      return nil
    }
    return object.value(forKey: key)
  }

  private static func appKitFrame(_ key: String, of object: AnyObject?) -> CGRect? {
    return (appKitValue(key, of: object) as? NSValue)?.cgRectValue
  }
}
#endif
