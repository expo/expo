import ExpoModulesCore
import Foundation
import Testing

@testable import ExpoObserve

@Suite("getUseGzip")
struct ObserveManifestTests {
  private final class MockConstantsWithManifest: NSObject, EXConstantsInterface {
    var constantsCallCount = 0
    var manifestCallCount = 0
    let manifestValue: [String: Any]?

    init(manifest: [String: Any]?) {
      self.manifestValue = manifest
    }

    func constants() -> [AnyHashable: Any]! {
      constantsCallCount += 1
      return manifestValue.map { ["manifest": $0] } ?? [:]
    }

    func manifest() -> [AnyHashable: Any]! {
      manifestCallCount += 1
      return manifestValue
    }
  }

  @Test
  func `getManifest reads manifest without calling constants`() {
    let appContext = AppContext()
    let provider = MockConstantsWithManifest(manifest: ["extra": ["eas": ["projectId": "proj-123"]]])
    appContext.constants = provider

    let manifest = getManifest(appContext)
    let extra = manifest?["extra"] as? [String: Any]
    let eas = extra?["eas"] as? [String: Any]

    #expect(eas?["projectId"] as? String == "proj-123")
    #expect(provider.manifestCallCount == 1)
    #expect(provider.constantsCallCount == 0)
  }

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
