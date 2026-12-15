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

  typealias InspectorTab = MacInspectorTab

  /// What the project in front does, for the line under its name in the toolbar.
  enum ProjectState {
    case loading
    case running
    case failed

    var title: String {
      switch self {
      case .loading: return "Loading"
      case .running: return "Running"
      case .failed: return "Error"
      }
    }
  }

  /// The user defaults that keep the layout of the window between launches.
  private enum DefaultsKey {
    static let showsNavigator = "EXMacWindowShowsNavigator"
    static let showsInspector = "EXMacWindowShowsInspector"
    static let inspectorTab = "EXMacWindowInspectorTab"
    static let zoomScale = "EXMacWindowZoomScale"
    static let drawerHeight = "EXMacWindowDrawerHeight"
  }

  /// The size chosen in Window > Device Size. `nil` is Free.
  @Published private(set) var devicePreset: DevicePreset? = .phone
  /// The scale chosen with Actual Size, a step of the Zoom menu, Zoom In or Zoom Out. The device shows
  /// at it, and the window grows to hold the device. `nil` is Zoom to Fit: the device is as large as
  /// the preview has room for, and never larger than its size. See `heldZoomScale`.
  @Published private(set) var chosenZoomScale: CGFloat? = {
    let scale = CGFloat(UserDefaults.standard.double(forKey: DefaultsKey.zoomScale))
    return scale > 0 ? min(max(scale, MacWindowLayout.minimumFitScale), 1) : nil
  }()
  /// The scale at which the project shows now.
  @Published private(set) var zoomScale: CGFloat = 1
  /// Whether the Mac window is the device at its size below the title bar, without the panes.
  @Published private(set) var isDeviceOnly = false
  @Published private(set) var isProjectInFront = false
  /// The name of the project in front. `EXRootViewController` sets it.
  @Published private(set) var projectName: String?
  /// The SDK version of the project in front, from its manifest.
  @Published private(set) var projectSDKVersion: String?
  @Published private(set) var projectState: ProjectState?

  @Published var showsNavigator = UserDefaults.standard.object(forKey: DefaultsKey.showsNavigator) as? Bool ?? true {
    didSet {
      if showsNavigator != oldValue {
        UserDefaults.standard.set(showsNavigator, forKey: DefaultsKey.showsNavigator)
        update()
      }
    }
  }

  @Published var showsInspector = UserDefaults.standard.bool(forKey: DefaultsKey.showsInspector) {
    didSet {
      if showsInspector != oldValue {
        UserDefaults.standard.set(showsInspector, forKey: DefaultsKey.showsInspector)
        update()
      }
    }
  }

  /// The tab chosen with its icon in the toolbar. Home has no Developer tab: see `visibleInspectorTab`.
  @Published var inspectorTab = UserDefaults.standard.string(forKey: DefaultsKey.inspectorTab)
    .flatMap(InspectorTab.init(rawValue:)) ?? .developer {
    didSet {
      if inspectorTab != oldValue {
        UserDefaults.standard.set(inspectorTab.rawValue, forKey: DefaultsKey.inspectorTab)
        toolbar.update()
      }
    }
  }

  /// The section of Home that the preview shows. Settings is a tab of the inspector, not a section.
  @Published var homeTab: HomeTab = .home
  /// Whether the preview shows the account in place of that section. The account is a section of
  /// the navigator too.
  @Published var showsAccount = false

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
  private var chosenLogPanelHeight: CGFloat = {
    let storedHeight = UserDefaults.standard.double(forKey: DefaultsKey.drawerHeight)
    return storedHeight > 0 ? max(LogPanel.minimumExpandedHeight, storedHeight) : LogPanel.defaultExpandedHeight
  }()
  /// The most height that a drag of its top edge gives the expanded drawer now.
  private var availableLogPanelHeight = LogPanel.defaultExpandedHeight
  /// Whether the next layout grows the window to hold the chosen height of the drawer. Only
  /// expanding the drawer and a drag of its top edge grow the window, so that a window made smaller
  /// by the user stays small.
  private var growsToHoldLogPanel = false

  /// Posted when `projectSize` changes. React Native then reads `Dimensions` again.
  @objc static let projectSizeDidChangeNotification = Notification.Name("EXMacProjectSizeDidChange")

  /// The window that shows Home and the project.
  @objc var projectWindow: UIWindow? {
    return window
  }

  /// The size of the project, which is its `Dimensions` in React Native: the size of its device, or of
  /// the preview with the Free size. A project behind Home keeps the size that it had in front.
  @objc private(set) var projectSize = CGSize.zero

  private weak var window: UIWindow?
  private var backdrop: DeviceBackdropWindow?
  private var systemMinimumSize: CGSize?
  private var systemMaximumSize: CGSize?
  /// The frame of the Mac window before Device Only. The window returns to it.
  private var frameBeforeDeviceOnly: CGRect?
  /// The frame the window is on its way back to after Device Only. `grow` waits, because a frame
  /// that it asks for from the small window would replace the frame that the window returns to.
  private var frameBeingRestored: CGRect?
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
    // The window is the device. A view that is larger than its window for a moment, such as the view
    // of a project before its first layout, must not show over the well and the panes.
    window.clipsToBounds = true
    systemMinimumSize = window.windowScene?.sizeRestrictions?.minimumSize
    systemMaximumSize = window.windowScene?.sizeRestrictions?.maximumSize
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
    if !isProjectInFront && isDeviceOnly {
      // Home has no device. This also lays out the window.
      setDeviceOnly(false)
    } else {
      update()
    }
  }

  @objc func setProjectName(_ projectName: String?) {
    if projectName != self.projectName {
      self.projectName = projectName
    }
  }

  /// The root view controller tells when the project in front has its manifest, runs or fails.
  @objc func projectStatusDidChange() {
    let visibleApp: EXKernelAppRecord? = EXKernel.sharedInstance().visibleApp
    let sdkVersion = visibleApp?.appLoader.manifest?.expoGoSDKVersion()
    if sdkVersion != projectSDKVersion {
      projectSDKVersion = sdkVersion
    }
    var state: ProjectState?
    if let status = visibleApp?.status {
      if status == kEXKernelAppRecordStatusRunning {
        state = .running
      } else {
        state = status == kEXKernelAppRecordStatusError ? .failed : .loading
      }
    }
    if state != projectState {
      projectState = state
    }
  }

  /// The root view controller tells when the system changes the safe area of the project's window.
  @objc func projectSafeAreaDidChange() {
    update()
  }

  func projectControlsDidResize() {
    update()
  }

  func select(_ devicePreset: DevicePreset?) {
    guard devicePreset != self.devicePreset else {
      return
    }
    self.devicePreset = devicePreset
    update()
  }

  /// Chooses the scale that the device shows at, or Zoom to Fit with `nil`.
  func select(zoomScale: CGFloat?) {
    guard zoomScale != chosenZoomScale else {
      return
    }
    chosenZoomScale = zoomScale
    if let zoomScale {
      UserDefaults.standard.set(Double(zoomScale), forKey: DefaultsKey.zoomScale)
    } else {
      UserDefaults.standard.removeObject(forKey: DefaultsKey.zoomScale)
    }
    update()
  }

  /// Shows the device at the next zoom step above the scale that it shows at now.
  func zoomIn() {
    if let zoomInStep {
      select(zoomScale: zoomInStep)
    }
  }

  /// Shows the device at the next zoom step below the scale that it shows at now.
  func zoomOut() {
    if let zoomOutStep {
      select(zoomScale: zoomOutStep)
    }
  }

  var canZoomIn: Bool {
    return zoomInStep != nil
  }

  var canZoomOut: Bool {
    return zoomOutStep != nil
  }

  /// Whether the window has a zoom now: a project shows as a device between the panes. The Free
  /// size fills the preview, and Device Only always shows the device at its size.
  var hasZoom: Bool {
    return isProjectInFront && devicePreset != nil && !isDeviceOnly
  }

  /// The largest zoom step that the display has room for with the device in use.
  var largestZoomStep: CGFloat? {
    guard let devicePreset else {
      return nil
    }
    return MacWindowLayout.zoomSteps.last { fit(of: devicePreset, scale: $0) == .fits }
  }

  private var zoomInStep: CGFloat? {
    guard hasZoom, let step = MacWindowLayout.zoomStep(above: zoomScale), let largestZoomStep, step <= largestZoomStep else {
      return nil
    }
    return step
  }

  private var zoomOutStep: CGFloat? {
    return hasZoom ? MacWindowLayout.zoomStep(below: zoomScale) : nil
  }

  /// Starts or ends Device Only. The window becomes the device at its size and the title bar, and
  /// returns to its earlier frame afterwards. The panes come back as they were.
  func setDeviceOnly(_ isDeviceOnly: Bool) {
    guard
      isDeviceOnly != self.isDeviceOnly,
      !isDeviceOnly || canShowDeviceOnly,
      let windowScene = window?.windowScene
    else {
      return
    }
    self.isDeviceOnly = isDeviceOnly
    if isDeviceOnly {
      // A window still on its way back from Device Only does not have its real frame yet.
      frameBeforeDeviceOnly = frameBeingRestored ?? windowScene.effectiveGeometry.systemFrame
      frameBeingRestored = nil
    } else if let frame = frameBeforeDeviceOnly {
      frameBeforeDeviceOnly = nil
      // A window cannot be larger than its maximum size, so the limit of Device Only goes first.
      setSizeRestrictions(of: windowScene, minimumSize: nil, maximumSize: systemMaximumSize)
      frameBeingRestored = frame
      windowScene.requestGeometryUpdate(.Mac(systemFrame: frame))
      // The system does not tell when the window has the frame.
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
        guard let self, self.frameBeingRestored == frame else {
          return
        }
        self.frameBeingRestored = nil
        self.update()
      }
    }
    update()
  }

  func toggleDeviceOnly() {
    setDeviceOnly(!isDeviceOnly)
  }

  /// Device Only shows a device at its size, so the display must have room for the device, its frame
  /// and the title bar. The Free size has no device.
  var canShowDeviceOnly: Bool {
    guard isProjectInFront, let devicePreset else {
      return false
    }
    return fit(
      of: devicePreset,
      scale: 1,
      sidePanesWidth: 0,
      heightBelowDevice: MacWindowLayout.heightBelowDevice(isDeviceOnly: true, drawerHeight: 0)
    ) == .fits
  }

  /// Whether the control bar shows below the device. A project in front has it. Device Only has it
  /// when the display has room for it below the device.
  private var showsControlBar: Bool {
    guard isProjectInFront, let devicePreset else {
      return false
    }
    guard isDeviceOnly else {
      return true
    }
    return fit(
      of: devicePreset,
      scale: 1,
      sidePanesWidth: 0,
      heightBelowDevice: MacWindowLayout.controlBarRoom
    ) == .fits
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

  /// The scale that the window holds the device at now. `nil` is Zoom to Fit. A chosen scale needs a
  /// display with room for the window that holds the device at it. Without that room, the device
  /// shows at Zoom to Fit. Device Only always shows the device at its size. The Free size has no zoom.
  var heldZoomScale: CGFloat? {
    if isDeviceOnly {
      return 1
    }
    guard let chosenZoomScale, let devicePreset, fit(of: devicePreset, scale: chosenZoomScale) == .fits else {
      return nil
    }
    return chosenZoomScale
  }

  /// Whether a device size can show now. Zoom to Fit shows every size. A chosen scale and Device Only
  /// show the sizes that the display has room for.
  func isAvailable(_ devicePreset: DevicePreset) -> Bool {
    guard let scale = isDeviceOnly ? 1 : chosenZoomScale else {
      return true
    }
    return fit(of: devicePreset, scale: scale) == .fits
  }

  /// The title of a device size in a menu. A size that is not available says why.
  func menuTitle(for devicePreset: DevicePreset) -> String {
    guard !isAvailable(devicePreset) else {
      return devicePreset.title
    }
    return devicePreset.menuTitle(for: fit(of: devicePreset, scale: isDeviceOnly ? 1 : chosenZoomScale ?? 1))
  }

  /// The scale of the device against its size, as the Zoom menu and its tooltip name it.
  var zoomTitle: String {
    return MacWindowLayout.zoomTitle(scale: zoomScale, isFit: devicePreset != nil && heldZoomScale == nil)
  }

  /// Whether the display has room for a window that shows the whole preset at `scale` with its frame
  /// between the open side panes, above the control bar, and the drawer when it shows.
  ///
  /// The expanded drawer counts with its smallest height, because it gives up height before the
  /// project does.
  private func fit(of devicePreset: DevicePreset, scale: CGFloat) -> DevicePreset.Fit {
    return fit(
      of: devicePreset,
      scale: scale,
      sidePanesWidth: sidePanesWidth,
      heightBelowDevice: MacWindowLayout.heightBelowDevice(
        isDeviceOnly: isDeviceOnly,
        drawerHeight: minimumLogPanelHeight
      )
    )
  }

  private func fit(
    of devicePreset: DevicePreset,
    scale: CGFloat,
    sidePanesWidth: CGFloat,
    heightBelowDevice: CGFloat
  ) -> DevicePreset.Fit {
    guard let usableDisplayFrame else {
      return .fits
    }
    var usableSize = usableDisplayFrame.size
    usableSize.width -= (sidePanesWidth * interfaceScale).rounded(.up)
    return DevicePreset.fit(
      of: MacWindowLayout.room(ofDevice: devicePreset.size, scale: scale),
      inDisplayOf: usableSize,
      titleBarHeight: titleBarHeight,
      logPanelHeight: heightBelowDevice,
      interfaceScale: interfaceScale
    )
  }

  /// Sets the height of the expanded drawer, from a drag of its top edge. While the window holds the
  /// device at a scale, the window grows to hold that height.
  func setLogPanelHeight(_ height: CGFloat) {
    chosenLogPanelHeight = max(LogPanel.minimumExpandedHeight, min(height, availableLogPanelHeight)).rounded(.down)
    UserDefaults.standard.set(Double(chosenLogPanelHeight), forKey: DefaultsKey.drawerHeight)
    growsToHoldLogPanel = true
    update()
  }

  private var inspectorTabs: MacInspectorTabs {
    return MacInspectorTabs(isShown: showsInspectorPane, chosenTab: inspectorTab)
  }

  /// The tab that the inspector shows. Home has no project to develop, so it shows Settings in place
  /// of Developer.
  var visibleInspectorTab: InspectorTab {
    return inspectorTabs.visibleTab(isProjectInFront: isProjectInFront)
  }

  /// The tab whose icon is selected in the toolbar. `nil` while the inspector is closed.
  var selectedInspectorTab: InspectorTab? {
    return inspectorTabs.selectedTab(isProjectInFront: isProjectInFront)
  }

  /// A click on the icon of a tab in the toolbar: opens the inspector at the tab, or closes the
  /// inspector when it shows that tab.
  func clickInspectorTab(_ tab: InspectorTab) {
    var tabs = inspectorTabs
    tabs.click(tab, isProjectInFront: isProjectInFront)
    inspectorTab = tabs.chosenTab
    showsInspector = tabs.isShown
  }

  /// Whether the inspector shows the developer menu of the project in front.
  var showsDeveloperMenu: Bool {
    return showsInspectorPane && visibleInspectorTab == .developer
  }

  /// Opens the inspector at a tab. Device Only has no inspector, so this ends Device Only.
  func showInspector(at tab: InspectorTab) {
    inspectorTab = tab
    showsInspector = true
    setDeviceOnly(false)
  }

  /// The title in the toolbar: the project in front, or the section of Home.
  var title: String {
    if isProjectInFront {
      return projectName ?? "Expo Go"
    }
    return showsAccount ? "Account" : homeTab.title
  }

  /// The line under the title of a project: its device size, its SDK and its state. Home has none.
  var subtitle: String? {
    guard isProjectInFront else {
      return nil
    }
    return MacWindowLayout.projectSubtitle(
      deviceName: devicePreset?.name ?? "Free",
      sdkVersion: projectSDKVersion,
      state: projectState?.title
    )
  }

  /// Whether the window has the drawer now. A project always has it while a folder is open. Home has
  /// it only while it is expanded. Device Only never has it.
  private var showsLogPanel: Bool {
    return hasLogPanel && !isDeviceOnly && (isProjectInFront || showsDevServerLogs)
  }

  private var showsNavigatorPane: Bool {
    return showsNavigator && !isDeviceOnly
  }

  private var showsInspectorPane: Bool {
    return showsInspector && !isDeviceOnly
  }

  private var minimumLogPanelHeight: CGFloat {
    return showsLogPanel ? LogPanel.minimumHeight(isExpanded: showsDevServerLogs) : 0
  }

  private var sidePanesWidth: CGFloat {
    return (showsNavigatorPane ? MacWindowLayout.navigatorWidth : 0)
      + (showsInspectorPane ? MacWindowLayout.inspectorWidth : 0)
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
      showsNavigator: showsNavigatorPane,
      showsInspector: showsInspectorPane
    )
    let devicePreset = isProjectInFront ? self.devicePreset : nil
    applySizeClassAndSafeArea(of: devicePreset, to: window)

    // Zoom to Fit makes the device fit the preview, so only a held scale keeps room for the device.
    let heldScale = devicePreset == nil ? nil : heldZoomScale
    var previewSize = MacWindowLayout.minimumPreviewSize
    let controlBarRoom = showsControlBar ? MacWindowLayout.controlBarRoom : 0
    if let devicePreset, let heldScale {
      var room = MacWindowLayout.room(ofDevice: devicePreset.size, scale: heldScale)
      room.height += controlBarRoom
      // Device Only is exactly the device. Between the panes, a small zoom step keeps the least preview.
      previewSize = isDeviceOnly
        ? room
        : CGSize(width: max(room.width, previewSize.width), height: max(room.height, previewSize.height))
    }
    var logPanelHeight: CGFloat = 0
    if showsLogPanel {
      logPanelHeight = LogPanel.height(
        isExpanded: showsDevServerLogs,
        chosenHeight: chosenLogPanelHeight,
        sceneHeight: sceneBounds.height,
        titleBarHeight: titleBarHeight,
        projectHeight: previewSize.height
      )
      availableLogPanelHeight = MacWindowLayout.maximumDrawerHeight(
        sceneHeight: sceneBounds.height,
        titleBarHeight: titleBarHeight,
        actualSizeDeviceHeight: heldScale == nil ? nil : previewSize.height,
        tallestSceneHeight: heldScale == nil ? sceneBounds.height : tallestSceneHeight(of: windowScene)
      )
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
    // Device Only is exactly the device. A small zoom step keeps the least height of every other window.
    if !isDeviceOnly {
      minimumSceneSize.height = max(minimumSceneSize.height, systemMinimumSize.height)
      // In a narrower window, AppKit moves the last items of the toolbar into a menu.
      minimumSceneSize.width = max(minimumSceneSize.width, toolbar.minimumSceneWidth(in: layout))
      if !isProjectInFront {
        minimumSceneSize.width = max(minimumSceneSize.width, MacWindowLayout.minimumHomeMacWidth / interfaceScale)
      }
    }
    var heldSceneSize = minimumSceneSize
    if growsToHoldLogPanel && showsLogPanel && heldScale != nil,
      let height = layout.sceneHeightToGrowTo(previewHeight: previewSize.height, drawerHeight: chosenLogPanelHeight) {
      heldSceneSize.height = max(heldSceneSize.height, height)
    }
    growsToHoldLogPanel = false
    if isDeviceOnly && heldScale != nil {
      // A window cannot be smaller than its minimum size, so the limits go first.
      setSizeRestrictions(of: windowScene, minimumSize: minimumSceneSize, maximumSize: minimumSceneSize)
      resize(windowScene, to: minimumSceneSize.macWindowSize(interfaceScale: interfaceScale))
    } else {
      if frameBeingRestored == nil {
        grow(windowScene, toHold: heldSceneSize.macWindowSize(interfaceScale: interfaceScale))
      }
      setSizeRestrictions(of: windowScene, minimumSize: minimumSceneSize, maximumSize: systemMaximumSize)
    }

    let preview = layout.previewFrame(drawerHeight: logPanelHeight)
    // A scene that is still on its way to its minimum size can leave the preview without room. Home
    // and a project with the Free size never get less than the minimum, so that they never lay out
    // for an empty window.
    var projectFrame = preview
    projectFrame.size.width = max(preview.width, MacWindowLayout.minimumPreviewSize.width)
    projectFrame.size.height = max(preview.height, MacWindowLayout.minimumPreviewSize.height)
    var zoomScale: CGFloat = 1
    // A project with a device size shows as a device: its window has the corners of the display, and
    // the backdrop draws the frame around it and the control bar below it. Home and a project with the
    // Free size fill the preview.
    var displayCorners: DevicePreset.DisplayCorners?
    var deviceArea = preview
    deviceArea.size.height = max(0, preview.height - controlBarRoom)
    if let devicePreset {
      zoomScale = heldScale
        ?? MacWindowLayout.fitScale(of: MacWindowLayout.framedSize(of: devicePreset.size), in: deviceArea)
      projectFrame = MacWindowLayout.deviceFrame(of: devicePreset.size, scale: zoomScale, in: deviceArea)
      displayCorners = devicePreset.displayCorners
    }
    setFrame(projectFrame, scale: zoomScale, of: window)
    Self.setDisplayCorners(displayCorners, of: window)
    var controlBarFrame: CGRect?
    if let displayCorners {
      let bezelFrame = MacWindowLayout.bezelFrame(around: projectFrame, scale: zoomScale)
      backdrop.showDeviceFrame(at: bezelFrame, corners: displayCorners, scale: zoomScale)
      if controlBarRoom > 0 {
        controlBarFrame = MacWindowLayout.controlBarFrame(below: bezelFrame, in: preview)
      }
    } else {
      backdrop.hideDeviceFrame()
    }
    backdrop.place(.controlBar, at: controlBarFrame)
    let projectSize = MacWindowLayout.projectSize(
      windowSize: projectFrame.size,
      isProjectInFront: isProjectInFront,
      lastProjectSize: self.projectSize
    )
    if projectSize != self.projectSize {
      self.projectSize = projectSize
      NotificationCenter.default.post(name: Self.projectSizeDidChangeNotification, object: self)
    }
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
  /// lays out for the device.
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
      return
    }
    if window.center != center {
      window.center = center
    }
    if window.transform != transform {
      window.transform = transform
    }
  }

  /// Gives the project's window the corners of a display, or square corners. The window clips the
  /// project to them.
  private static func setDisplayCorners(_ corners: DevicePreset.DisplayCorners?, of window: UIWindow) {
    let layer = window.layer
    guard let corners, !corners.isUniform else {
      let radius = corners?.left ?? 0
      if layer.mask != nil {
        layer.mask = nil
      }
      if layer.cornerRadius != radius {
        layer.cornerCurve = .continuous
        layer.cornerRadius = radius
      }
      return
    }
    // A layer has one corner radius, so a display with two has a mask.
    let outline = UIBezierPath.displayOutline(in: window.bounds, leftRadius: corners.left, rightRadius: corners.right)
    let mask = layer.mask as? CAShapeLayer ?? CAShapeLayer()
    if mask.path != outline.cgPath {
      mask.path = outline.cgPath
    }
    if layer.mask !== mask {
      layer.cornerRadius = 0
      layer.mask = mask
    }
  }

  /// Clips a window that covers the bottom edge of the project's window, such as the loading bar, to
  /// the corners that the project's window has now. `overlay` is as wide as that window, and both end
  /// at the same bottom edge.
  @objc func clipToDisplayCorners(_ overlay: UIWindow) {
    guard let layer = window?.layer else {
      return
    }
    var displayFrame = layer.bounds
    displayFrame.origin.y = overlay.bounds.height - displayFrame.height
    if let outline = layer.mask as? CAShapeLayer {
      let mask = CAShapeLayer()
      mask.path = outline.path
      mask.frame = displayFrame
      overlay.layer.mask = mask
    } else if layer.cornerRadius > 0 {
      // A layer of the size of the display draws the curve of its corners as the project's window does.
      let mask = CALayer()
      mask.backgroundColor = UIColor.black.cgColor
      mask.cornerCurve = layer.cornerCurve
      mask.cornerRadius = layer.cornerRadius
      mask.frame = displayFrame
      overlay.layer.mask = mask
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

  private func setSizeRestrictions(of windowScene: UIWindowScene, minimumSize: CGSize?, maximumSize: CGSize?) {
    guard let sizeRestrictions = windowScene.sizeRestrictions else {
      return
    }
    if let minimumSize, sizeRestrictions.minimumSize != minimumSize {
      sizeRestrictions.minimumSize = minimumSize
    }
    if let maximumSize, sizeRestrictions.maximumSize != maximumSize {
      sizeRestrictions.maximumSize = maximumSize
    }
    if let minimumSize {
      setAppKitMinimumSize(minimumSize.macWindowSize(interfaceScale: interfaceScale))
    }
  }

  /// UIKit gives the AppKit window a minimum size only when it makes the window, and it scales that
  /// size to Mac points twice. A drag stops at that size and at the minimum of the scene, whichever
  /// is larger, so a window that opened with a larger minimum could not shrink to a smaller one.
  ///
  /// The scene fills the window, title bar included, so its minimum is the minimum of the content.
  private func setAppKitMinimumSize(_ size: CGSize) {
    let key = "contentMinSize"
    guard
      let appKitWindow,
      let currentSize = (Self.appKitValue(key, of: appKitWindow) as? NSValue)?.cgSizeValue,
      currentSize != size
    else {
      return
    }
    appKitWindow.setValue(NSValue(cgSize: size), forKey: key)
  }

  /// The AppKit window of the scene, found by the toolbar that they share. `nil` until AppKit has
  /// made it.
  private var appKitWindow: NSObject? {
    guard let toolbar = window?.windowScene?.titlebar?.toolbar else {
      return nil
    }
    let application = Self.appKitValue("sharedApplication", of: NSClassFromString("NSApplication"))
    let appKitWindows = Self.appKitValue("windows", of: application as AnyObject?) as? [NSObject]
    return appKitWindows?.first { Self.appKitValue("toolbar", of: $0) as AnyObject? === toolbar }
  }

  /// Makes the Mac window `size`, in Mac points, for Device Only. Unlike `grow`, this also makes the
  /// window smaller.
  private func resize(_ windowScene: UIWindowScene, to size: CGSize) {
    let frame = windowScene.effectiveGeometry.systemFrame
    guard frame.size != size, let usableDisplayFrame else {
      return
    }
    windowScene.requestGeometryUpdate(.Mac(systemFrame: frame.resized(to: size, inside: usableDisplayFrame)))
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

  /// The height of the scene, in iOS points, when the Mac window keeps its top edge and its bottom
  /// edge is at the bottom of the space for windows on its display.
  ///
  /// A drag of the top edge of the drawer measures itself against the window. So the window must not
  /// move during the drag, and it grows at its bottom edge only.
  private func tallestSceneHeight(of windowScene: UIWindowScene) -> CGFloat {
    guard let usableDisplayFrame else {
      return windowScene.coordinateSpace.bounds.height
    }
    let roomBelowTopEdge = (usableDisplayFrame.maxY - windowScene.effectiveGeometry.systemFrame.minY).rounded(.down)
    return (roomBelowTopEdge / interfaceScale).rounded(.down)
  }

  /// The number of Mac points per iOS point. Mac Catalyst draws the iPad idiom at 77 % of its size.
  var interfaceScale: CGFloat {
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
  static func appKitValue(_ key: String, of object: AnyObject?) -> Any? {
    guard let object, object.responds(to: NSSelectorFromString(key)) else {
      return nil
    }
    return object.value(forKey: key)
  }

  static func appKitFrame(_ key: String, of object: AnyObject?) -> CGRect? {
    return (appKitValue(key, of: object) as? NSValue)?.cgRectValue
  }
}
#endif
