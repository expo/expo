import Foundation
import Testing

@testable import ExpoObserve

struct ObserveEndpointTests {
  @Test(arguments: ["metrics", "logs", "traces"])
  func sendsIngestionKeyToExpo(signal: String) throws {
    let endpoint = try #require(ObserveEndpoint(baseUrl: nil, projectId: "project", ingestionKey: "test-key"))
    let request = endpoint.request(for: signal)
    #expect(request.url?.absoluteString == "https://o.expo.dev/project/v1/\(signal)")
    #expect(request.value(forHTTPHeaderField: "Expo-Observe-Ingestion-Key") == "test-key")
    #expect(endpoint.redirectDelegate != nil)
  }

  @Test(arguments: ["https://collector.example", "https://o.expo.dev.example", "http://o.expo.dev"])
  func omitsIngestionKeyForCustomEndpoints(baseUrl: String) throws {
    let endpoint = try #require(ObserveEndpoint(baseUrl: baseUrl, projectId: "project", ingestionKey: "test-key"))
    let request = endpoint.request(for: "logs")
    #expect(request.url?.absoluteString == "\(baseUrl)/project/v1/logs")
    #expect(request.value(forHTTPHeaderField: "Expo-Observe-Ingestion-Key") == nil)
    #expect(endpoint.redirectDelegate == nil)
  }

  @Test(arguments: [nil, "", "invalid\nkey", String(repeating: "x", count: 1025)] as [String?])
  func ignoresMissingOrInvalidKeys(key: String?) throws {
    let endpoint = try #require(ObserveEndpoint(baseUrl: nil, projectId: "project", ingestionKey: key))
    #expect(endpoint.request(for: "logs").value(forHTTPHeaderField: "Expo-Observe-Ingestion-Key") == nil)
    #expect(endpoint.redirectDelegate == nil)
  }
}
