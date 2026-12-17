import ExpoModulesCore

#if !os(tvOS)
import WebKit
#endif

public class ConstantsModule: Module {
  private var fallbackSystemFonts: [String]?

  private lazy var constants: [String: Any] = {
    guard let provider = appContext?.constants else {
      return [:]
    }
    if let constants = provider.constantsExcludingSystemFonts() {
      return constants
    }
    var allConstants = provider.constants() as? [String: Any] ?? [:]
    fallbackSystemFonts = allConstants.removeValue(forKey: "systemFonts") as? [String]
    return allConstants
  }()

  public func definition() -> ModuleDefinition {
    Name("ExponentConstants")

    Constants {
      return constants
    }

    Constant("systemFonts") {
      if let fallbackSystemFonts = self.fallbackSystemFonts {
        return fallbackSystemFonts
      }
      return self.appContext?.constants?.resolvedSystemFontNames() ?? []
    }

    AsyncFunction("getWebViewUserAgentAsync") { () -> String? in
      #if os(tvOS)
      return nil
      #else
      let webView = WKWebView()
      return webView.value(forKey: "userAgent") as? String
      #endif
    }.runOnQueue(.main)
  }
}
