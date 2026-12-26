import ExpoModulesCore

#if !os(tvOS)
import WebKit
#endif

@ExpoModule("ExponentConstants")
public final class ConstantsModule: Module {
  /// The keys of the constants that the `@JS` properties of the module define.
  private enum ConstantKey: String, CaseIterable {
    case sessionId
    case executionEnvironment
    case statusBarHeight
    case deviceName
    case systemFonts
    case debugMode
    case isHeadless
    case platform
    case manifest
  }

  private static let propertyNames = Set(ConstantKey.allCases.map(\.rawValue))

  /// All constants of a provider that doesn't compute each constant separately, such as the one in Expo Go.
  /// They are read once, because such a provider computes all of them on each call. `nil` with the default provider.
  /// Only the JavaScript thread reads it.
  private lazy var allConstants: [String: Any]? = {
    guard let provider = appContext?.constants, !provider.computesConstantsSeparately else {
      return nil
    }
    return provider.constants() as? [String: Any]
  }()

  public func definition() -> ModuleDefinition {
    // The constants of a custom provider that the properties don't define, for example `linkingUri` in Expo Go.
    Constants {
      guard let allConstants = self.allConstants else {
        return [:]
      }
      return allConstants.filter { !Self.propertyNames.contains($0.key) }
    }
  }

  // Each constant is computed on its first read. Some of them are expensive, for example `systemFonts`.

  @JS(.cached)
  var sessionId: String? {
    constant(.sessionId)
  }

  @JS(.cached)
  var executionEnvironment: String? {
    constant(.executionEnvironment)
  }

  @JS(.cached)
  var statusBarHeight: Double? {
    constant(.statusBarHeight)
  }

  @JS(.cached)
  var deviceName: String? {
    constant(.deviceName)
  }

  @JS(.cached)
  var systemFonts: [String]? {
    constant(.systemFonts)
  }

  @JS(.cached)
  var debugMode: Bool? {
    constant(.debugMode)
  }

  @JS(.cached)
  var isHeadless: Bool? {
    constant(.isHeadless)
  }

  @JS(.cached)
  var platform: [String: Any]? {
    constant(.platform)
  }

  @JS(.cached)
  var manifest: [String: Any]? {
    constant(.manifest)
  }

  // `WKWebView` is main-actor isolated.
  @JS
  @MainActor
  func getWebViewUserAgentAsync() async -> String? {
    #if os(tvOS)
    return nil
    #else
    let webView = WKWebView()
    return webView.value(forKey: "userAgent") as? String
    #endif
  }

  private func constant<Value>(_ key: ConstantKey) -> Value? {
    if let allConstants {
      return allConstants[key.rawValue] as? Value
    }
    return appContext?.constants?.constant(forKey: key.rawValue) as? Value
  }
}
