// Copyright 2015-present 650 Industries. All rights reserved.

public import EXManifests

@objc(EXApiUtil)
@objcMembers
public class ApiUtil: NSObject {
  // NOTE(@kitten): Keep in sync with Android's `ExponentUrls.HTTPS_HOSTS`
  private static let httpsHosts = [
    "exp.host",
    "exponentjs.com",
    "u.expo.dev",
    "staging-u.expo.dev"
  ]

  // NOTE: Keep in sync with Android's `EAS_UPDATE_HOSTS`
  private static let easUpdateHosts = ["u.expo.dev", "staging-u.expo.dev"]

  public static func isHttpsHost(_ host: String?) -> Bool {
    return httpsHosts.contains(host ?? "")
  }

  public static func isEASUpdateHost(_ host: String?) -> Bool {
    return easUpdateHosts.contains(host ?? "")
  }

  public static func canSendSession(to url: URL?) -> Bool {
    return url?.scheme == "https" && isEASUpdateHost(url?.host)
  }

  public static func redirectRequest(_ request: URLRequest) -> URLRequest {
    guard !canSendSession(to: request.url) else {
      return request
    }
    var redirectRequest = request
    redirectRequest.setValue(nil, forHTTPHeaderField: "Expo-Session")
    return redirectRequest
  }

  public static func bundleUrlFromManifest(_ manifest: Manifest) -> URL? {
    return bundleUrlFromManifest(manifest, relativeTo: nil)
  }

  public static func bundleUrlFromManifest(_ manifest: Manifest, relativeTo manifestUrl: URL?) -> URL? {
    return self.encodedUrlFromString(manifest.bundleUrl(), relativeTo: manifestUrl)
  }

  /**
   Returns the manifest JSON with `extra.expoClient.iconUrl` resolved against the URL the manifest was
   served from. Development servers send it relative to that URL, like the bundle URL.
   */
  public static func manifestJSONByResolvingIconUrl(_ manifestJSON: [String: Any], relativeTo manifestUrl: URL?) -> [String: Any] {
    guard var extra = manifestJSON["extra"] as? [String: Any],
      var expoClient = extra["expoClient"] as? [String: Any],
      let iconUrl = expoClient["iconUrl"] as? String,
      !iconUrl.isEmpty,
      let resolvedUrl = encodedUrlFromString(iconUrl, relativeTo: manifestUrl) else {
      return manifestJSON
    }
    var resolvedManifestJSON = manifestJSON
    expoClient["iconUrl"] = resolvedUrl.absoluteString
    extra["expoClient"] = expoClient
    resolvedManifestJSON["extra"] = extra
    return resolvedManifestJSON
  }

  public static func encodedUrlFromString(_ urlString: String) -> URL? {
    return encodedUrlFromString(urlString, relativeTo: nil)
  }

  public static func encodedUrlFromString(_ urlString: String, relativeTo baseUrl: URL?) -> URL? {
    let encodedUrlString = urlString.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
    let normalizedBaseUrl = baseUrl.flatMap(normalizeExpoScheme)
    let resolvedUrl: URL?
    if let normalizedBaseUrl {
      resolvedUrl = URL(string: urlString, relativeTo: normalizedBaseUrl)?.absoluteURL
        ?? URL(string: encodedUrlString, relativeTo: normalizedBaseUrl)?.absoluteURL
    } else {
      resolvedUrl = URL(string: urlString) ?? URL(string: encodedUrlString)
    }
    return resolvedUrl.flatMap(normalizeExpoScheme)
  }

  /** Converts schemes to the http(s) schemes used to fetch their resources */
  private static func normalizeExpoScheme(_ url: URL) -> URL? {
    guard url.scheme == "exp" || url.scheme == "exps" else {
      return url
    }
    guard var components = URLComponents(url: url, resolvingAgainstBaseURL: true) else {
      return nil
    }
    components.scheme = url.scheme == "exps" || isHttpsHost(url.host) ? "https" : "http"
    return components.url
  }
}
