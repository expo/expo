// Copyright 2021-present 650 Industries. (AKA Expo) All rights reserved.

import ExpoModulesCore

@ExpoModule("ExpoSystemUI")
public class ExpoSystemUIModule: Module {
  private static let colorKey = "ExpoSystemUI.backgroundColor"

  private var userDefaults: UserDefaults {
    appContext?.config.userDefaults ?? .standard
  }

  public override func didCreate() {
    // The app registers the modules on the JavaScript thread, and the window is available only on the main thread.
    Task { @MainActor [weak self] in
      self?.restoreBackgroundColor()
    }
  }

  @JS
  @MainActor
  func getBackgroundColorAsync() async -> String? {
    // Get the root view controller of the delegate window.
    guard let window = UIApplication.shared.delegate?.window,
      let backgroundColor = window?.rootViewController?.view.backgroundColor?.cgColor
    else {
      return nil
    }
    return EXUtilities.hexString(with: backgroundColor)
  }

  @JS
  @MainActor
  func setBackgroundColorAsync(color: Int?) async {
    setBackgroundColor(color)
  }

  @MainActor
  private func restoreBackgroundColor() {
    let color = userDefaults.integer(forKey: Self.colorKey)
    if color > 0 {
      setBackgroundColor(color)
    } else {
      // TODO: Maybe read from the app manifest instead of from Info.plist.
      // Set / reset the initial color on reload and app start.
      let colorFromPlugin = Bundle.main.object(forInfoDictionaryKey: "RCTRootViewBackgroundColor") as? Int
      setBackgroundColor(colorFromPlugin)
    }
  }

  @MainActor
  private func setBackgroundColor(_ color: Int?) {
    // Uses required reason API based on the following reason: CA92.1
    if let color {
      userDefaults.set(color, forKey: Self.colorKey)
    } else {
      userDefaults.removeObject(forKey: Self.colorKey)
    }
    applyBackgroundColor(color)
  }

  @MainActor
  private func applyBackgroundColor(_ color: Int?) {
    guard let color else {
      if let window = UIApplication.shared.delegate?.window {
        // Uses required reason API based on the following reason: CA92.1
        userDefaults.removeObject(forKey: Self.colorKey)
        let interfaceStyle = window?.traitCollection.userInterfaceStyle
        window?.backgroundColor = nil

        switch interfaceStyle {
        case .dark:
          window?.rootViewController?.view.backgroundColor = .black
        case .light:
          window?.rootViewController?.view.backgroundColor = .white
        default:
          window?.rootViewController?.view.backgroundColor = .white
        }
      }
      return
    }
    userDefaults.set(color, forKey: Self.colorKey)
    let backgroundColor = EXUtilities.uiColor(color)
    // Set the app-wide window, this could have future issues when running multiple React apps,
    // i.e. dev client can't use expo-system-ui.
    // Without setting the window backgroundColor, native-stack modals will show the wrong color.
    if let window = UIApplication.shared.delegate?.window {
      window?.backgroundColor = backgroundColor
      window?.rootViewController?.view.backgroundColor = backgroundColor
    }
  }
}
