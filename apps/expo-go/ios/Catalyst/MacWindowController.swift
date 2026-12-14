// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI
import UIKit

/// Sizes what the Mac window shows. Home fills the window. A project takes the size, the size class
/// and the safe area of the device chosen in Window > Device Size and sits centred in the window,
/// or fills the window when that size is Free. While a folder is open, the log panel can show
/// beside the project.
@objc(EXMacWindowController)
final class MacWindowController: NSObject {
  @objc static let shared = MacWindowController()

  /// The size chosen in Window > Device Size. `nil` is Free.
  private(set) var devicePreset: DevicePreset? = .phone
  private(set) var isProjectInFront = false

  /// Whether the dev server log panel shows beside a project. Opening a folder shows it, closing the
  /// folder hides it, and Window > Show Dev Server Logs changes it in between.
  var showsDevServerLogs = false {
    didSet {
      if showsDevServerLogs != oldValue {
        update()
      }
    }
  }

  private weak var window: UIWindow?
  private var backdrop: DeviceBackdropWindow?
  private var systemMinimumSize: CGSize?

  // Keeps the Home sidebar, which is 286 pt wide at every window width, to about a third of the window.
  private static let homeMinimumWidth: CGFloat = 830
  private static let projectMinimumWidth: CGFloat = 320

  private override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(windowDidBecomeVisible(_:)),
      name: UIWindow.didBecomeVisibleNotification,
      object: nil
    )
  }

  func attach(to window: UIWindow) {
    if backdrop?.windowScene !== window.windowScene {
      // A window stays in the scene it was made for.
      backdrop?.isHidden = true
      backdrop = nil
    }
    self.window = window
    systemMinimumSize = window.windowScene?.sizeRestrictions?.minimumSize
    update()
  }

  @objc func setProjectInFront(_ isProjectInFront: Bool) {
    guard isProjectInFront != self.isProjectInFront else {
      return
    }
    self.isProjectInFront = isProjectInFront
    update()
  }

  func select(_ devicePreset: DevicePreset?) {
    guard devicePreset != self.devicePreset else {
      return
    }
    self.devicePreset = devicePreset
    update()
  }

  /// Folds or unfolds the device in use. The project keeps running.
  func toggleFold() {
    if let otherPosture {
      select(otherPosture)
    }
  }

  /// The posture that the device in use takes when it folds or unfolds. `nil` when the device does
  /// not fold, or when the display has no room for that posture.
  var otherPosture: DevicePreset? {
    guard let otherPosture = effectiveDevicePreset?.otherPosture, fit(of: otherPosture) == .fits else {
      return nil
    }
    return otherPosture
  }

  /// The chosen preset, or `nil` (Free) when the display has no room for it.
  var effectiveDevicePreset: DevicePreset? {
    guard let devicePreset, fit(of: devicePreset) == .fits else {
      return nil
    }
    return devicePreset
  }

  /// Whether the display has room for a window that shows the whole preset, and the log panel when
  /// it shows.
  func fit(of devicePreset: DevicePreset) -> DevicePreset.Fit {
    guard let usableDisplayFrame else {
      return .fits
    }
    return devicePreset.fit(
      inDisplayOf: usableDisplayFrame.size,
      titleBarHeight: titleBarHeight,
      logPanelWidth: logPanelWidth,
      interfaceScale: interfaceScale
    )
  }

  /// Whether the window has the log panel now. Home never has it.
  private var showsLogPanel: Bool {
    return isProjectInFront && showsDevServerLogs
  }

  private var logPanelWidth: CGFloat {
    return showsLogPanel ? LogPanel.width : 0
  }

  private func update() {
    guard let window, let windowScene = window.windowScene, let systemMinimumSize else {
      return
    }
    let sceneBounds = windowScene.coordinateSpace.bounds
    let devicePreset = isProjectInFront ? effectiveDevicePreset : nil
    applySizeClassAndSafeArea(of: devicePreset, to: window)

    guard devicePreset != nil || showsLogPanel else {
      backdrop?.placeLogPanel(at: nil)
      backdrop?.isHidden = true
      setFrame(sceneBounds, of: window, in: windowScene)
      var minimumSize = systemMinimumSize
      minimumSize.width = isProjectInFront ? Self.projectMinimumWidth : Self.homeMinimumWidth
      windowScene.sizeRestrictions?.minimumSize = minimumSize
      return
    }

    // Read before the backdrop shows: until then the project's window is the one that fills the scene.
    let titleBarHeight = self.titleBarHeight
    let backdrop = showBackdrop(in: windowScene)
    let logPanelFrame = showsLogPanel ? LogPanel.frame(in: backdrop.bounds, titleBarHeight: titleBarHeight) : nil
    backdrop.placeLogPanel(at: logPanelFrame)

    let minimumSceneSize: CGSize
    let projectFrame: CGRect
    if let devicePreset {
      minimumSceneSize = devicePreset.minimumSceneSize(titleBarHeight: titleBarHeight, logPanelWidth: logPanelWidth)
      projectFrame = devicePreset.frame(in: sceneBounds, titleBarHeight: titleBarHeight, logPanelWidth: logPanelWidth)
    } else {
      minimumSceneSize = CGSize(width: Self.projectMinimumWidth + LogPanel.width, height: systemMinimumSize.height)
      projectFrame = LogPanel.freeProjectFrame(in: sceneBounds, titleBarHeight: titleBarHeight)
    }
    grow(windowScene, toHold: minimumSceneSize.macWindowSize(interfaceScale: interfaceScale))
    windowScene.sizeRestrictions?.minimumSize = minimumSceneSize
    setFrame(projectFrame, of: window, in: windowScene)
  }

  /// Gives the project the size class and the safe area of a device. Without a device, Home and
  /// the project have those of the Mac window.
  ///
  /// The root view controller holds the project's view controller, which inherits both.
  private func applySizeClassAndSafeArea(of devicePreset: DevicePreset?, to window: UIWindow) {
    guard let viewController = window.rootViewController else {
      return
    }
    let safeAreaInsets = devicePreset?.safeAreaInsets ?? .zero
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

  /// Places the project's window, and the dev menu windows that cover it.
  ///
  /// The system resizes a window with its scene only while the window fills the scene. A window with
  /// another frame keeps it, so a device size holds, and a window that fills the scene again follows it.
  private func setFrame(_ frame: CGRect, of window: UIWindow, in windowScene: UIWindowScene) {
    // React Native observes `frame` on this window to update `Dimensions`.
    if window.frame != frame {
      window.frame = frame
    }
    for overlay in windowScene.windows where Self.coversProject(overlay) {
      // Not `frame`: the floating button's window is moved aside with a transform while it is hidden.
      overlay.bounds.size = frame.size
      overlay.center = CGPoint(x: frame.midX, y: frame.midY)
    }
  }

  private static func coversProject(_ window: Any?) -> Bool {
    return window is DevMenuWindow || window is DevMenuFABWindow
  }

  @objc private func windowDidBecomeVisible(_ notification: Notification) {
    if Self.coversProject(notification.object) {
      update()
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

  /// Grows the Mac window to at least `minimumSize`, in Mac points. A device size or the log panel
  /// never shrinks the window.
  private func grow(_ windowScene: UIWindowScene, toHold minimumSize: CGSize) {
    guard let usableDisplayFrame else {
      return
    }
    let frame = windowScene.effectiveGeometry.systemFrame
    let grownFrame = frame.grown(toHold: minimumSize, inside: usableDisplayFrame)
    if grownFrame != frame {
      windowScene.requestGeometryUpdate(.Mac(systemFrame: grownFrame))
    }
  }

  /// A window that fills the scene has the height of the title bar as its top safe area inset.
  private var titleBarHeight: CGFloat {
    if let backdrop, !backdrop.isHidden {
      return backdrop.safeAreaInsets.top
    }
    return window?.safeAreaInsets.top ?? 0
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

/// Fills the scene behind a project that has a device size or the log panel, so that the space
/// around the project does not read as part of it. Holds the log panel. Tells when the scene's size
/// or its title bar changes.
private final class DeviceBackdropWindow: UIWindow {
  private let backdropViewController: DeviceBackdropViewController

  init(windowScene: UIWindowScene, onSceneChange: @escaping () -> Void) {
    backdropViewController = DeviceBackdropViewController(onSceneChange: onSceneChange)
    super.init(windowScene: windowScene)
    windowLevel = .normal - 1
    backgroundColor = .systemGray4
    isHidden = true
    rootViewController = backdropViewController
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  // React Native puts its alerts and error screens in the key window of the active scene, and
  // measures that window for `Dimensions`. A click in the log panel must leave the project's window key.
  override var canBecomeKey: Bool {
    return false
  }

  /// Shows the log panel at `frame`, in the coordinates of this window, or removes it.
  func placeLogPanel(at frame: CGRect?) {
    backdropViewController.placeLogPanel(at: frame)
  }
}

private final class DeviceBackdropViewController: UIViewController {
  private let onSceneChange: () -> Void
  private var logPanel: UIViewController?

  init(onSceneChange: @escaping () -> Void) {
    self.onSceneChange = onSceneChange
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    onSceneChange()
  }

  override func viewSafeAreaInsetsDidChange() {
    super.viewSafeAreaInsetsDidChange()
    onSceneChange()
  }

  func placeLogPanel(at frame: CGRect?) {
    guard let frame else {
      removeLogPanel()
      return
    }
    let logPanel = self.logPanel ?? addLogPanel()
    if logPanel.view.frame != frame {
      logPanel.view.frame = frame
    }
  }

  private func addLogPanel() -> UIViewController {
    let logPanel = UIHostingController(rootView: HStack(spacing: 0) {
      Divider()
      DevServerLogView(controller: .shared)
    })
    addChild(logPanel)
    view.addSubview(logPanel.view)
    logPanel.didMove(toParent: self)
    self.logPanel = logPanel
    return logPanel
  }

  private func removeLogPanel() {
    guard let logPanel else {
      return
    }
    logPanel.willMove(toParent: nil)
    logPanel.view.removeFromSuperview()
    logPanel.removeFromParent()
    self.logPanel = nil
  }
}
#endif
