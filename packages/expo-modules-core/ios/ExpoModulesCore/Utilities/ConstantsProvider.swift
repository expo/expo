// Copyright 2025-present 650 Industries. All rights reserved.

internal final class ConstantsProvider: EXConstantsInterface, Sendable {
  static let shared = ConstantsProvider()

  private enum ManifestState {
    case notRead
    case read([String: Any]?)
  }

  /// The embedded app config doesn't change while the app runs, so it's read and parsed only once.
  private let manifestState = Mutex(ManifestState.notRead)

  func constants() -> [AnyHashable: Any] {
    // Some constants can be safely read only on the main thread
    let (statusBarHeight, deviceName, systemFonts) = performSynchronouslyOnMainActor {
      return (
        getStatusBarHeight(),
        getDeviceName(),
        getSystemFontNames()
      )
    }
    var result = cheapConstants()
    result["statusBarHeight"] = statusBarHeight
    result["deviceName"] = deviceName
    result["systemFonts"] = systemFonts

    // Deprecated, but still used internally. We need to check if the manifest is set, otherwise it will result in
    // an error where the whole manifest is null since we cannot wrap an Optional null in JS correctly.
    if let manifest = readManifest() {
      result["manifest"] = manifest
    }
    return result
  }

  /// Returns the value of one constant, or `nil` when there is no constant with this key. Unlike `constants()`,
  /// it doesn't compute the other constants, such as the list of system fonts.
  func constant(forKey key: String) -> Any? {
    switch key {
    case "statusBarHeight":
      return performSynchronouslyOnMainActor { getStatusBarHeight() }
    case "deviceName":
      return performSynchronouslyOnMainActor { getDeviceName() }
    case "systemFonts":
      return performSynchronouslyOnMainActor { getSystemFontNames() }
    case "manifest":
      return readManifest()
    default:
      return cheapConstants()[key]
    }
  }

  /// The constants that are cheap to compute and can be read on any thread.
  private func cheapConstants() -> [AnyHashable: Any] {
    #if DEBUG
    let isDebugXcodeScheme = true
    #else
    let isDebugXcodeScheme = false
    #endif

    return [
      "sessionId": UUID().uuidString,
      "executionEnvironment": "bare",
      "debugMode": isDebugXcodeScheme,
      "isHeadless": false,
      "platform": [
        "ios": [
          "buildNumber": getBuildVersion() ?? ""
        ]
      ]
    ]
  }

  private func readManifest() -> [String: Any]? {
    return manifestState.withLock { state in
      if case .read(let manifest) = state {
        return manifest
      }
      let manifest = getManifest()
      state = .read(manifest)
      return manifest
    }
  }
}

extension EXConstantsInterface {
  /**
   Returns the value of the constant with the given key, or `nil` when the provider has no constant with this key.
   The default provider computes only the requested constant. A custom provider, such as the one in Expo Go,
   computes all its constants and returns one of them.
   */
  public func constant(forKey key: String) -> Any? {
    if let provider = self as? ConstantsProvider {
      return provider.constant(forKey: key)
    }
    return constants()[key]
  }

  /**
   Whether the provider computes each constant separately in `constant(forKey:)`, as the default provider does.
   A custom provider, such as the one in Expo Go, computes all its constants at once, so read them once with `constants()`.
   */
  public var computesConstantsSeparately: Bool {
    return self is ConstantsProvider
  }
}

private func getBuildVersion() -> String? {
  return Bundle.main.infoDictionary?["CFBundleVersion"] as? String
}

@MainActor
private func getStatusBarHeight() -> Double {
  #if os(iOS)
  let statusBarSize = UIApplication.shared.statusBarFrame.size
  return min(statusBarSize.width, statusBarSize.height)
  #else
  return 0
  #endif
}

@MainActor
private func getSystemFontNames() -> [String] {
  #if os(iOS) || os(tvOS)
  let familyNames = UIFont.familyNames
  var fontNames = Set<String>()

  // "System Font" is added to `UIFont.familyNames` in iOS 15, and the font names that
  // correspond with it are dot prefixed .SFUI-* fonts which log the following warning
  // when passed in to `UIFont.fontNames(forFamilyName:)`:
  // > CoreText note: Client requested name “.SFUI-HeavyItalic”, it will get TimesNewRomanPSMT rather than the intended font.
  // All system UI font access should be through proper APIs such as `CTFontCreateUIFontForLanguage()` or `UIFont.systemFont(ofSize:)`.
  for familyName in familyNames where familyName != "System Font" {
    fontNames.insert(familyName)
    UIFont.fontNames(forFamilyName: familyName).forEach { fontName in
      fontNames.insert(fontName)
    }
  }
  return fontNames.sorted()
  #elseif os(macOS)
  return NSFontManager.shared.availableFontFamilies
  #endif
}

@MainActor
private func getDeviceName() -> String {
  #if os(iOS) || os(tvOS)
  return UIDevice.current.name
  #elseif os(macOS)
  return ProcessInfo.processInfo.hostName
  #endif
}

private func findEXConstantsBundle() -> Bundle? {
  let bundleName = "EXConstants.bundle"

  // Check the main app bundle first (standard CocoaPods setup)
  if let bundleUrl = Bundle.main.resourceURL?.appendingPathComponent(bundleName),
     let bundle = Bundle(url: bundleUrl) {
    return bundle
  }

  // Fall back to the bundle containing this code, which handles the case where
  // EXConstants.bundle is embedded inside a dynamic framework (e.g. expo-brownfield xcframework)
  if let bundleUrl = Bundle(for: ConstantsProvider.self).resourceURL?.appendingPathComponent(bundleName),
     let bundle = Bundle(url: bundleUrl) {
    return bundle
  }

  // When using expo precompiled modules and brownfield, EXConstants.bundle may be in different frameworks.
  // Scan all loaded frameworks as a fallback to find EXConstants.bundle regardless of location.
  for framework in Bundle.allFrameworks {
    guard let bundleUrl = framework.resourceURL?.appendingPathComponent(bundleName),
          let bundle = Bundle(url: bundleUrl) else {
      continue
    }
    return bundle
  }

  return nil
}

private func getManifest() -> [String: Any]? {
  guard let bundle = findEXConstantsBundle(),
        let url = bundle.url(forResource: "app", withExtension: "config") else {
    log.error("Unable to find the embedded app config")
    return nil
  }
  do {
    let configData = try Data(contentsOf: url)
    return try JSONSerialization.jsonObject(with: configData, options: []) as? [String: Any]
  } catch {
    log.error("Error reading the embedded app config: \(error)")
    return nil
  }
}

public struct EmbeddedFingerprint {
  public let hash: String
  /** Nil when the build embedded no version. Two hashes then cannot be compared. */
  public let fingerprintVersion: String?
  /** The sources the hash was computed from. Empty when the build embedded none. */
  public let sources: [[String: Any]]

  public static func read() -> EmbeddedFingerprint? {
    // Absent in a release build, or with `EXPO_SKIP_FINGERPRINT_EMBED` set. Not an error.
    guard let bundle = findEXConstantsBundle(),
          let url = bundle.url(forResource: "app", withExtension: "fingerprint"),
          let contents = try? String(contentsOf: url, encoding: .utf8),
          let data = contents.data(using: .utf8),
          let parsed = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let hash = parsed["hash"] as? String,
          !hash.isEmpty else {
      return nil
    }
    return EmbeddedFingerprint(
      hash: hash,
      fingerprintVersion: parsed["fingerprintVersion"] as? String,
      sources: parsed["sources"] as? [[String: Any]] ?? []
    )
  }
}
