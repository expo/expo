// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation

// Query parameters that select what Expo Go loads. The rest of a deep link's query belongs to the project.
private let projectQueryParameters: Set<String> = [
  "release-channel",
  "runtime-version",
  "channel-name",
  "snack",
  "snack-channel"
]

func normalizeUrl(_ url: String) -> String {
  guard var urlComponents = URLComponents(string: url) else {
    return url
  }

  // The deep link path does not identify the project, but the query after it can.
  if let deepLinkRange = urlComponents.path.range(of: "/--/") {
    urlComponents.path = String(urlComponents.path[..<deepLinkRange.lowerBound])
    let projectQueryItems = urlComponents.percentEncodedQueryItems?.filter {
      projectQueryParameters.contains($0.name)
    } ?? []
    urlComponents.percentEncodedQueryItems = projectQueryItems.isEmpty ? nil : projectQueryItems
  }

  // Build URL without scheme
  var components: [String] = []
  if let host = urlComponents.host {
    components.append(host)
  }
  if let port = urlComponents.port {
    components.append(":\(port)")
  }
  components.append(urlComponents.path)
  if let query = urlComponents.query {
    components.append("?\(query)")
  }

  return components.joined()
}

func isUpdatePermalink(_ url: String) -> Bool {
  guard let components = URLComponents(string: url) else {
    return false
  }
  return components.host == "u.expo.dev" && components.path.hasPrefix("/update/")
}

// Projects with request proxying have permalinks on their own host.
func updateLaunchURL(permalink: String) -> String {
  guard var components = URLComponents(string: permalink), !ApiUtil.isEASUpdateHost(components.host) else {
    return permalink
  }
  components.host = "u.expo.dev"
  components.port = nil
  return components.string ?? permalink
}

func sanitizeUrlString(_ urlString: String) -> String? {
  var sanitizedUrl = urlString.trimmingCharacters(in: .whitespacesAndNewlines)

  if !sanitizedUrl.contains("://") {
    if sanitizedUrl.hasPrefix("@") {
      sanitizedUrl = "exp://exp.host/" + sanitizedUrl
    } else {
      sanitizedUrl = "http://" + sanitizedUrl
    }
  }

  guard URL(string: sanitizedUrl) != nil else {
    return nil
  }

  return sanitizedUrl
}

func toExpURLString(_ url: URL) -> String {
  guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
    return url.absoluteString
  }

  if let scheme = components.scheme?.lowercased(), scheme == "exp" || scheme == "exps" {
    return url.absoluteString
  }

  if let scheme = components.scheme?.lowercased(), scheme == "http" || scheme == "https" {
    components.scheme = "exp"
    return components.url?.absoluteString ?? url.absoluteString
  }

  return url.absoluteString
}
