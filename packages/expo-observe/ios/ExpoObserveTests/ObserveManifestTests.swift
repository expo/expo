import Testing

@testable import ExpoObserve

@Suite("getUseGzip")
struct ObserveManifestTests {
  @Test
  func `only the none compression turns gzip off`() {
    let cases: [(compression: Any?, useGzip: Bool)] = [
      (nil, true),
      ("gzip", true),
      ("none", false),
      ("deflate", true),
      (false, true),
    ]
    for (compression, useGzip) in cases {
      var observe: [String: Any] = [:]
      observe["compression"] = compression
      let manifest: [String: Any] = ["extra": ["eas": ["observe": observe]]]
      #expect(getUseGzip(manifest) == useGzip, "compression: \(String(describing: compression))")
    }
  }
}
