// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import UIKit
import ExpoModulesCore

@MainActor
class SettingsManager: ObservableObject {
  @Published var shakeToShowDevMenu = true
  @Published var threeFingerLongPressEnabled = true
  @Published var selectedTheme = 0
  @Published var buildInfo: [String: Any] = [:]
  @Published var completedLessons: Set<Int> = []

  private static let completedLessonsKey = "ExpoGoCompletedLessons"
  private static let selectedThemeKey = "ExpoGoSelectedTheme"

  static var savedUserInterfaceStyle: UIUserInterfaceStyle {
    userInterfaceStyle(forTheme: UserDefaults.standard.integer(forKey: selectedThemeKey))
  }

  init() {
    loadDevSettings()
    loadThemeSettings()
    loadBuildInfo()
    loadCompletedLessons()
  }

  // MARK: - Lesson Completion

  func isLessonCompleted(_ lessonId: Int) -> Bool {
    completedLessons.contains(lessonId)
  }

  func refreshCompletedLessons() {
    loadCompletedLessons()
  }

  private func loadCompletedLessons() {
    let ids = UserDefaults.standard.array(forKey: Self.completedLessonsKey) as? [Int] ?? []
    completedLessons = Set(ids)
  }

  func updateShakeGesture(_ enabled: Bool) {
    shakeToShowDevMenu = enabled
    saveDevSetting(key: "shakeToShow", value: enabled)
    DevMenuManager.shared.setMotionGestureEnabled(enabled)
  }

  func updateThreeFingerGesture(_ enabled: Bool) {
    threeFingerLongPressEnabled = enabled
    saveDevSetting(key: "threeFingerLongPress", value: enabled)
    DevMenuManager.shared.setTouchGestureEnabled(enabled)
  }

  func updateTheme(_ themeIndex: Int) {
    selectedTheme = themeIndex
    UserDefaults.standard.set(themeIndex, forKey: Self.selectedThemeKey)
    applyThemeChange(themeIndex)
  }

  private func loadDevSettings() {
    shakeToShowDevMenu = DevMenuManager.shared.getMotionGestureEnabled()
    threeFingerLongPressEnabled = DevMenuManager.shared.getTouchGestureEnabled()
  }

  private func saveDevSetting(key: String, value: Bool) {
    var devMenuSettings = UserDefaults.standard.dictionary(forKey: "RCTDevMenu") ?? [:]
    devMenuSettings[key] = value
    UserDefaults.standard.set(devMenuSettings, forKey: "RCTDevMenu")
  }

  private func loadBuildInfo() {
    let buildConstants = BuildConstants.sharedInstance
    let versions = Versions.sharedInstance

    buildInfo = [
      "appName": Bundle.main.infoDictionary?["CFBundleDisplayName"] ?? "Expo Go",
      "appVersion": getFormattedAppVersion(),
      "expoRuntimeVersion": buildConstants.expoRuntimeVersion,
      "supportedExpoSdks": versions.sdkVersion,
      "appIcon": getAppIcon()
    ]
  }

  private func getAppIcon() -> String {
    var appIcon = ""
    var appIconName: String?

    if let bundleIcons = Bundle.main.infoDictionary?["CFBundleIcons"] as? [String: Any],
       let primaryIcon = bundleIcons["CFBundlePrimaryIcon"] as? [String: Any],
       let iconFiles = primaryIcon["CFBundleIconFiles"] as? [String] {
      appIconName = iconFiles.last
    }

    if let appIconName, let resourcePath = Bundle.main.resourcePath {
      let appIconPath = "\(resourcePath)/\(appIconName).png"
      appIcon = "file://\(appIconPath)"
    }

    return appIcon
  }

  private func getFormattedAppVersion() -> String {
    let shortVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "Unknown"
    let buildVersion = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "Unknown"
    return "\(shortVersion) (\(buildVersion))"
  }

  private func loadThemeSettings() {
    selectedTheme = UserDefaults.standard.integer(forKey: Self.selectedThemeKey)
  }

  private func applyThemeChange(_ themeIndex: Int) {
    let style = Self.userInterfaceStyle(forTheme: themeIndex)
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
    for window in windows {
      UIView.transition(with: window, duration: 0.3, options: .transitionCrossDissolve) {
        window.overrideUserInterfaceStyle = style
        window.rootViewController?.setNeedsStatusBarAppearanceUpdate()
      }
    }
  }

  private static func userInterfaceStyle(forTheme themeIndex: Int) -> UIUserInterfaceStyle {
    switch themeIndex {
    case 1: // Light
      return .light
    case 2: // Dark
      return .dark
    default:
      return .unspecified
    }
  }
}

/// Gives each window the saved theme when it shows. The developer menu, the Mac backdrop and the
/// React Native error screens make their windows after launch, so a style set once misses them.
@MainActor
final class ThemeWindowObserver: NSObject {
  static let shared = ThemeWindowObserver()

  private override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(windowDidBecomeVisible(_:)),
      name: UIWindow.didBecomeVisibleNotification,
      object: nil
    )
  }

  @objc private func windowDidBecomeVisible(_ notification: Notification) {
    (notification.object as? UIWindow)?.overrideUserInterfaceStyle = SettingsManager.savedUserInterfaceStyle
  }
}
