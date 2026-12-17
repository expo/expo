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
  var systemFonts: [String] {
    return Thread.isMainThread ? getSystemFontNames() : DispatchQueue.main.sync(execute: getSystemFontNames)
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
    fontNames.formUnion(UIFont.fontNames(forFamilyName: familyName))
  }
  return fontNames.sorted()
  #elseif os(macOS)
  return NSFontManager.shared.availableFontFamilies
  #endif
}
