// Copyright 2015-present 650 Industries. All rights reserved.

import ExpoModulesCore
import EXManifests
import Combine

@objc
@MainActor
public class DevMenuManager: NSObject {
  @objc static let shared = DevMenuManager()

  private let menuWillShowSubject = PassthroughSubject<Void, Never>()
  var menuWillShowPublisher: AnyPublisher<Void, Never> {
    menuWillShowSubject.eraseToAnyPublisher()
  }

  private let sourceExplorerPresentationSubject = CurrentValueSubject<Bool, Never>(false)
  var sourceExplorerPresentationPublisher: AnyPublisher<Bool, Never> {
    sourceExplorerPresentationSubject.eraseToAnyPublisher()
  }

  private let manifestSubject = PassthroughSubject<Void, Never>()
  var manifestPublisher: AnyPublisher<Void, Never> {
    manifestSubject.eraseToAnyPublisher()
  }

  var window: DevMenuWindow?
  var fabWindow: DevMenuFABWindow?
  private(set) var onboardingContentHeight: CGFloat?
  private var isNavigatingHome = false
  private var didHandleInitialContentAppear = false

  /// True when the current Snack session is a lesson or playground.
  /// Forces the FAB to stay visible even if the user disabled the preference.
  @objc var isLessonLikeSession: Bool = false

  @objc var canLaunchDevMenuOnStart = true
  @objc var canShowFloatingActionButton = true

  @objc(applyLaunchParamsFromURL:)
  @discardableResult
  func applyLaunchParams(from url: URL) -> URL {
    let launch = ExpoLauncherURL(url)
    if launch.disablesOnboarding {
      DevMenuPreferences.isOnboardingFinished = true
    }
    if launch.disablesFab {
      canShowFloatingActionButton = false
      updateFABVisibility()
    }
    if launch.disablesAutoLaunch {
      canLaunchDevMenuOnStart = false
    }
    return launch.targetURL ?? launch.strippedURL
  }

  override init() {
    super.init()
    self.window = DevMenuWindow(manager: self)
    DevMenuPreferences.setup()

    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleContentDidAppear),
      name: Notification.Name("RCTContentDidAppearNotification"),
      object: nil
    )
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }

  var currentManifest: Manifest? {
    return EXKernel.sharedInstance().visibleApp.appLoader.manifest
  }

  var currentManifestURL: URL? {
    return EXKernel.sharedInstance().visibleApp.appLoader.manifestUrl
  }

  var currentBundleURL: URL? {
    guard let manifest = currentManifest else { return nil }
    return ApiUtil.bundleUrlFromManifest(manifest, relativeTo: currentManifestURL)
  }

  var hasActiveApp: Bool {
    return EXKernel.sharedInstance().visibleApp.appManager.reactHost != nil
  }

  var isCurrentAppSnack: Bool {
    guard let url = currentManifestURL?.absoluteString else { return false }
    return url.contains("snack")
  }

  @objc var isVisible: Bool {
#if targetEnvironment(macCatalyst)
    return MacWindowController.shared.showsDeveloperMenu
#else
    return !(window?.isHidden ?? true)
#endif
  }

  @objc
  @discardableResult
  func openMenu() -> Bool {
    return setVisibility(true)
  }

  @discardableResult
  func openSourceExplorer() -> Bool {
    guard openMenu() else { return false }
    DispatchQueue.main.async {
      self.sourceExplorerPresentationSubject.send(true)
    }
    return true
  }

  func sourceExplorerDidPresent() {
    sourceExplorerPresentationSubject.send(false)
  }

  @objc
  @discardableResult
  func closeMenu(completion: (() -> Void)? = nil) -> Bool {
#if targetEnvironment(macCatalyst)
    // The developer menu is a tab of the inspector. It covers nothing, so it stays open.
    return false
#else
    if isVisible {
      window?.closeBottomSheet(completion)
      return true
    }
    return false
#endif
  }

  @objc
  @discardableResult
  func hideMenu() -> Bool {
    return setVisibility(false)
  }

  @objc
  @discardableResult
  func toggleMenu() -> Bool {
#if targetEnvironment(macCatalyst)
    if isVisible {
      MacWindowController.shared.showsInspector = false
      return true
    }
    return openMenu()
#else
    return isVisible ? closeMenu() : openMenu()
#endif
  }

  private func setVisibility(_ visible: Bool) -> Bool {
    if isVisible == visible { return false }
    if visible && !hasActiveApp { return false }

#if targetEnvironment(macCatalyst)
    // The developer menu is a tab of the inspector, which only the person closes, so hiding the menu
    // does nothing.
    if visible {
      MacWindowController.shared.showInspector(at: .developer)
    }
    return visible
#else
    if visible {
      sourceExplorerPresentationSubject.send(false)
      menuWillShowSubject.send()
      DispatchQueue.main.async {
        self.updateFABVisibility()

        if self.window?.windowScene == nil {
          self.window?.windowScene = SceneGeometry.foregroundActiveScene()
        }
        self.window?.makeKeyAndVisible()
      }
    } else {
      DispatchQueue.main.async {
        self.window?.closeBottomSheet(nil)
      }
    }
    return true
#endif
  }

  func reload() {
    hideMenu()
    EXKernel.sharedInstance().reloadVisibleApp()
  }

  @objc func goHome() {
    isNavigatingHome = true
    isLessonLikeSession = false
#if targetEnvironment(macCatalyst)
    // On the Mac, a project that runs keeps running behind Home, and its source session stays with it.
    let visibleApp: EXKernelAppRecord? = EXKernel.sharedInstance().visibleApp
    if visibleApp?.status != kEXKernelAppRecordStatusRunning {
      ProjectSourceSession.end()
    }
#else
    ProjectSourceSession.end()
#endif
    fabWindow?.setVisible(false, animated: false)
    EXKernel.sharedInstance().switchTasks()
  }

  /// Hides the FAB immediately. Used during app reload to avoid jank.
  @objc func hideFAB() {
    fabWindow?.setVisible(false, animated: false)
  }

  func togglePerformanceMonitor() {
    EXKernel.sharedInstance().visibleApp.appManager.togglePerformanceMonitor()
  }

  func toggleElementInspector() {
    EXKernel.sharedInstance().visibleApp.appManager.toggleElementInspector()
  }

  func openJSInspector() {
    EXKernel.sharedInstance().visibleApp.appManager.selectDevMenuItem(withKey: "dev-remote-debug")
  }

  func toggleFastRefresh() {
    EXKernel.sharedInstance().visibleApp.appManager.selectDevMenuItem(withKey: "dev-hmr")
  }

  func getAppInfo() -> AppInfo {
    let manifest = currentManifest
    let manifestURL = currentManifestURL

    let appName = manifest?.name() ?? bundleDisplayName()
    let appVersion = manifest?.version() ?? formattedAppVersion()
    let runtimeVersion: String? = nil
    let sdkVersion = manifest?.expoGoSDKVersion()
    let hostUrl = manifestURL?.absoluteString
    let appIcon = manifest?.iosAppIconUrl() ?? bundleAppIcon()
    let engine = "Hermes"

    return AppInfo(
      appName: appName,
      appVersion: appVersion,
      runtimeVersion: runtimeVersion,
      sdkVersion: sdkVersion,
      hostUrl: hostUrl,
      appIcon: appIcon,
      engine: engine
    )
  }

  func getDevSettings() -> DevSettings {
    let appManager = EXKernel.sharedInstance().visibleApp.appManager
    let isDev = appManager.enablesDeveloperTools()

    return DevSettings(
      isElementInspectorAvailable: isDev,
      isHotLoadingAvailable: appManager.isHotLoadingAvailable(),
      isPerfMonitorAvailable: appManager.isPerfMonitorAvailable(),
      isJSInspectorAvailable: isDev,
      isHotLoadingEnabled: appManager.isHotLoadingEnabled()
    )
  }

  func updateFABVisibility() {
#if !targetEnvironment(macCatalyst)
    // The Mac has the Developer tab of the inspector and ⌘D in place of the floating button.
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }

      if self.fabWindow == nil {
        if let windowScene = SceneGeometry.foregroundActiveScene() {
          self.setupFABWindowIfNeeded(for: windowScene)
        }
      }

      let shouldShow = (DevMenuPreferences.showFloatingActionButton || self.isLessonLikeSession)
        && self.canShowFloatingActionButton
        && !self.isVisible
        && self.hasActiveApp
        && !self.isNavigatingHome
        && DevMenuPreferences.isOnboardingFinished
      self.fabWindow?.setVisible(shouldShow, animated: true)
    }
#endif
  }

  func setupFABWindowIfNeeded(for windowScene: UIWindowScene) {
    guard fabWindow == nil else { return }
    fabWindow = DevMenuFABWindow(manager: self, windowScene: windowScene)
  }

  @objc func attachGestureRecognizerToWindow(_ window: UIWindow) {
    let gestureRecognizer = DevMenuGestureRecognizer()
    gestureRecognizer.addTarget(self, action: #selector(handleThreeFingerLongPress(_:)))
    window.addGestureRecognizer(gestureRecognizer)
  }

  @objc func handleThreeFingerLongPress(_ recognizer: UIGestureRecognizer) {
    if recognizer.state == .began, DevMenuPreferences.touchGestureEnabled {
      if toggleMenu() {
        let feedback = UIImpactFeedbackGenerator(style: .light)
        feedback.prepare()
        feedback.impactOccurred()
      }

      recognizer.isEnabled = false
      recognizer.isEnabled = true
    }
  }

  func shouldShowOnboarding() -> Bool {
    return !isOnboardingFinished
  }

  @objc var isOnboardingFinished: Bool {
    return DevMenuPreferences.isOnboardingFinished
  }

  @objc func setOnboardingFinished(_ finished: Bool) {
    DevMenuPreferences.isOnboardingFinished = finished
  }

  func setOnboardingContentHeight(_ height: CGFloat?) {
    guard onboardingContentHeight != height else {
      return
    }
    onboardingContentHeight = height
    window?.invalidateSheetDetents()
  }

  @objc func getMotionGestureEnabled() -> Bool {
    return DevMenuPreferences.motionGestureEnabled
  }

  @objc func setMotionGestureEnabled(_ enabled: Bool) {
    DevMenuPreferences.motionGestureEnabled = enabled
  }

  @objc func getTouchGestureEnabled() -> Bool {
    return DevMenuPreferences.touchGestureEnabled
  }

  @objc func setTouchGestureEnabled(_ enabled: Bool) {
    DevMenuPreferences.touchGestureEnabled = enabled
  }

  @objc func notifyManifestChanged() {
    isNavigatingHome = false
    manifestSubject.send()
  }

  @objc private func handleContentDidAppear() {
    // Onboarding / auto-launch should only run once per process. The FAB visibility
    // update must run on every app load so the FAB picks up the new session state
    // (e.g. switching between lessons).
    if !didHandleInitialContentAppear {
      didHandleInitialContentAppear = true
#if targetEnvironment(macCatalyst)
      // The onboarding teaches the floating button and the gestures, which the Mac does not have.
      let showsOnboarding = false
#else
      let showsOnboarding = shouldShowOnboarding()
#endif
      if canLaunchDevMenuOnStart && (showsOnboarding || DevMenuPreferences.showsAtLaunch) {
        openMenu()
        return
      }
    }
    updateFABVisibility()
  }

  private func bundleDisplayName() -> String {
    return "Expo Go"
  }

  private func formattedAppVersion() -> String {
    let shortVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
    let buildVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
    return "\(shortVersion) (\(buildVersion))"
  }

  private func bundleAppIcon() -> String {
    guard let iconFiles = (Bundle.main.infoDictionary?["CFBundleIcons"] as? [String: Any])?["CFBundlePrimaryIcon"] as? [String: Any],
          let iconName = (iconFiles["CFBundleIconFiles"] as? [String])?.last else {
      return ""
    }
    let resourcePath = Bundle.main.resourcePath ?? ""
    return "file://" + resourcePath + "/" + iconName + ".png"
  }
}
