import Testing

@testable import ExpoObserve

@Suite("getUseGzip")
struct ObserveManifestTests {
  @Test
  func `compression defaults to gzip only for the Expo Observe endpoint`() {
    let customEndpoint = "https://otel.example.com"
    let cases: [(endpointUrl: String?, compression: Any?, useGzip: Bool)] = [
      (nil, nil, true),
      (nil, "gzip", true),
      (nil, "none", false),
      (nil, "deflate", true),
      (nil, false, true),
      (customEndpoint, nil, false),
      (customEndpoint, "gzip", true),
      (customEndpoint, "none", false),
      (customEndpoint, "deflate", false),
    ]
    for (endpointUrl, compression, useGzip) in cases {
      var observe: [String: Any] = [:]
      observe["endpointUrl"] = endpointUrl
      observe["compression"] = compression
      let manifest: [String: Any] = ["extra": ["eas": ["observe": observe]]]
      #expect(
        getUseGzip(manifest) == useGzip,
        "endpointUrl: \(String(describing: endpointUrl)), compression: \(String(describing: compression))"
      )
    }
  }
}
