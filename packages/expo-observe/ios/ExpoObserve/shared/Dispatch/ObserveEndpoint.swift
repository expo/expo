import Foundation

internal struct ObserveEndpoint: Sendable {
  private static let defaultBaseUrl = "https://o.expo.dev"
  private let projectUrl: URL
  private let ingestionKey: String?

  init?(baseUrl: String?, projectId: String, ingestionKey: String?) {
    let baseUrl = baseUrl ?? Self.defaultBaseUrl
    guard let url = URL(string: baseUrl) else {
      return nil
    }
    projectUrl = url.appendingPathComponent("\(projectId)/v1")
    if baseUrl == Self.defaultBaseUrl || baseUrl == Self.defaultBaseUrl + "/",
      let ingestionKey, (1...1024).contains(ingestionKey.utf8.count),
      ingestionKey.utf8.allSatisfy({ (33...126).contains($0) })
    {
      self.ingestionKey = ingestionKey
    } else {
      self.ingestionKey = nil
    }
  }

  func request(for signal: String) -> URLRequest {
    var request = URLRequest(url: projectUrl.appendingPathComponent(signal))
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    // Keep Observe uploads out of the network traces that Observe collects.
    request.setValue("1", forHTTPHeaderField: "Expo-AppMetrics-Skip")
    request.setValue(ingestionKey, forHTTPHeaderField: "Expo-Observe-Ingestion-Key")
    return request
  }

  var redirectDelegate: URLSessionTaskDelegate? {
    ingestionKey == nil ? nil : RejectRedirects()
  }

  // URLSession can forward custom headers to a redirect target.
  private final class RejectRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
      _ session: URLSession,
      task: URLSessionTask,
      willPerformHTTPRedirection response: HTTPURLResponse,
      newRequest request: URLRequest
    ) async -> URLRequest? {
      nil
    }
  }
}
