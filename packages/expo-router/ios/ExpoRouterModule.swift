import ExpoModulesCore

public final class ExpoRouterModule: Module {
  private static var reloadURLs: [String: String] = [:]

  public func definition() -> ModuleDefinition {
    Name("ExpoRouter")

    Function("getReloadURL") { (appURL: String) -> String? in
      Self.reloadURLs[appURL]
    }

    Function("setReloadURL") { (appURL: String, url: String) in
      Self.reloadURLs[appURL] = url
    }
  }
}
