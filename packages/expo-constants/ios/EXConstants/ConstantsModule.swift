import ExpoModulesCore

#if !os(tvOS)
import WebKit
#endif

@ExpoModule("ExponentConstants")
public class ConstantsModule: Module {
  private lazy var constants = appContext?.constants?.constants() as? [String: Any] ?? [:]

  @JS(.cached)
  var appOwnership: ValueOrUndefined<String?> {
    constant("appOwnership")
  }

  @JS(.cached)
  var debugMode: ValueOrUndefined<Bool?> {
    constant("debugMode")
  }

  @JS(.cached)
  var deviceName: ValueOrUndefined<String?> {
    constant("deviceName")
  }

  @JS(.cached)
  var executionEnvironment: ValueOrUndefined<String?> {
    constant("executionEnvironment")
  }

  @JS(.cached)
  var experienceUrl: ValueOrUndefined<String?> {
    constant("experienceUrl")
  }

  @JS(.cached)
  var expoRuntimeVersion: ValueOrUndefined<String?> {
    constant("expoRuntimeVersion")
  }

  @JS(.cached)
  var expoVersion: ValueOrUndefined<String?> {
    constant("expoVersion")
  }

  @JS(.cached)
  var isDetached: ValueOrUndefined<Bool?> {
    constant("isDetached")
  }

  @JS(.cached)
  var isHeadless: ValueOrUndefined<Bool?> {
    constant("isHeadless")
  }

  @JS(.cached)
  var linkingUri: ValueOrUndefined<String?> {
    constant("linkingUri")
  }

  @JS(.cached)
  var manifest: [String: Any]? {
    constants["manifest"] as? [String: Any]
  }

  @JS(.cached)
  var platform: [String: Any]? {
    constants["platform"] as? [String: Any]
  }

  @JS(.cached)
  var sessionId: ValueOrUndefined<String?> {
    constant("sessionId")
  }

  @JS(.cached)
  var statusBarHeight: ValueOrUndefined<Double?> {
    constant("statusBarHeight")
  }

  @JS(.cached)
  var supportedExpoSdks: ValueOrUndefined<[String]?> {
    constant("supportedExpoSdks")
  }

  @JS(.cached)
  var systemFonts: ValueOrUndefined<[String]?> {
    constant("systemFonts")
  }

  @JS
  @MainActor
  func getWebViewUserAgentAsync() async -> String? {
    #if os(tvOS)
    return nil
    #else
    return WKWebView().value(forKey: "userAgent") as? String
    #endif
  }

  private func constant<Value: AnyArgument>(_ key: String) -> ValueOrUndefined<Value?> {
    guard let value = constants[key] else {
      return .undefined
    }
    return .value(unwrapped: value as? Value)
  }
}
