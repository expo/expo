// Copyright 2025-present 650 Industries. All rights reserved.

internal final class ConstantsProvider: NSObject, EXConstantsInterface, @unchecked Sendable {
  static let shared = ConstantsProvider()

  private enum CacheState<Value> {
    case uncached
    case cached(Value)
  }

  private let sessionId = UUID().uuidString
  private let manifestCache = Mutex<CacheState<[String: Any]?>>(.uncached)
  private let systemFontsCache = Mutex<[String]?>(nil)
  private let deviceNameCache = Mutex<String?>(nil)

  func manifest() -> [AnyHashable: Any]? {
    return cachedManifest()
  }

  func systemFontNames() -> [String] {
    if let cached = systemFontsCache.withLock({ $0 }) {
      return cached
    }
    let fonts = performSynchronouslyOnMainActor {
      getSystemFontNames()
    }
    return systemFontsCache.withLock { cached in
      if let cached {
        return cached
      }
      cached = fonts
      return fonts
    }
  }

  func constants() -> [AnyHashable: Any] {
    return constants(includeSystemFonts: true)
  }

  internal func constants(includeSystemFonts: Bool) -> [AnyHashable: Any] {
    let cachedDeviceName = deviceNameCache.withLock { $0 }
    let cachedSystemFonts = includeSystemFonts ? systemFontsCache.withLock({ $0 }) : nil
    let needsSystemFonts = includeSystemFonts && cachedSystemFonts == nil

    // Some constants can be safely read only on the main thread
    let (statusBarHeight, deviceName, fetchedSystemFonts) = performSynchronouslyOnMainActor {
      return (
        getStatusBarHeight(),
        cachedDeviceName ?? getDeviceName(),
        needsSystemFonts ? getSystemFontNames() : nil
      )
    }

    if cachedDeviceName == nil {
      deviceNameCache.withLock { cached in
        if cached == nil {
          cached = deviceName
        }
      }
    }

    let resolvedSystemFonts: [String]?
    if let fetchedSystemFonts {
      resolvedSystemFonts = systemFontsCache.withLock { cached in
        if let cached {
          return cached
        }
        cached = fetchedSystemFonts
        return fetchedSystemFonts
      }
    } else {
      resolvedSystemFonts = cachedSystemFonts
    }

    #if DEBUG
    let isDebugXcodeScheme = true
    #else
    let isDebugXcodeScheme = false
    #endif

    var result: [AnyHashable: Any] = [
      "sessionId": sessionId,
      "executionEnvironment": "bare",
      "statusBarHeight": statusBarHeight,
      "deviceName": deviceName,
      "debugMode": isDebugXcodeScheme,
      "isHeadless": false,
      "platform": [
        "ios": [
          "buildNumber": getBuildVersion() ?? ""
        ]
      ]
    ]
    if let resolvedSystemFonts {
      result["systemFonts"] = resolvedSystemFonts
    }
    // Deprecated, but still used internally. We need to check if the manifest is set, otherwise it will result in
    // an error where the whole manifest is null since we cannot wrap an Optional null in JS correctly.
    if let manifest = cachedManifest() {
      result["manifest"] = manifest
    }
    return result
  }

  private func cachedManifest() -> [String: Any]? {
    if case .cached(let manifest) = manifestCache.withLock({ $0 }) {
      return manifest
    }
    let manifest = getManifest()
    return manifestCache.withLock { state in
      if case .cached(let existing) = state {
        return existing
      }
      state = .cached(manifest)
      return manifest
    }
  }
}

public extension EXConstantsInterface {
  func appManifest() -> [String: Any]? {
    if let manifest = self.manifest {
      return manifest() as? [String: Any]
    }
    return constants()["manifest"] as? [String: Any]
  }

  func constantsExcludingSystemFonts() -> [String: Any]? {
    guard let provider = self as? ConstantsProvider else {
      return nil
    }
    return provider.constants(includeSystemFonts: false) as? [String: Any]
  }

  func resolvedSystemFontNames() -> [String] {
    if let systemFontNames = self.systemFontNames {
      return systemFontNames() ?? []
    }
    return constants()["systemFonts"] as? [String] ?? []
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
