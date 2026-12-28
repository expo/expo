// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest
@testable import Expo_Go

final class ApiUtilTests: XCTestCase {
  private func resolvedIconUrl(_ iconUrl: String, manifestUrl: String) -> String? {
    let manifest: [String: Any] = ["extra": ["scopeKey": "@a/b", "expoClient": ["name": "App", "iconUrl": iconUrl]]]
    let resolved = ApiUtil.manifestJSONByResolvingIconUrl(manifest, relativeTo: URL(string: manifestUrl))
    let extra = resolved["extra"] as? [String: Any]
    let expoClient = extra?["expoClient"] as? [String: Any]
    XCTAssertEqual(extra?["scopeKey"] as? String, "@a/b")
    XCTAssertEqual(expoClient?["name"] as? String, "App")
    return expoClient?["iconUrl"] as? String
  }

  func testResolvesARelativeIconUrlAgainstTheManifestUrl() {
    XCTAssertEqual(resolvedIconUrl("assets/icon.png", manifestUrl: "http://10.0.0.5:8081"), "http://10.0.0.5:8081/assets/icon.png")
    XCTAssertEqual(resolvedIconUrl("assets/icon.png", manifestUrl: "https://abc.on.expo.app/"), "https://abc.on.expo.app/assets/icon.png")
    XCTAssertEqual(resolvedIconUrl("assets/my icon.png", manifestUrl: "http://10.0.0.5:8081"), "http://10.0.0.5:8081/assets/my%20icon.png")
  }

  func testResolvesToAUrlThatCanBeFetchedFromAnExpManifestUrl() {
    XCTAssertEqual(resolvedIconUrl("assets/icon.png", manifestUrl: "exp://10.0.0.5:8081"), "http://10.0.0.5:8081/assets/icon.png")
    XCTAssertEqual(resolvedIconUrl("assets/icon.png", manifestUrl: "exps://abc.on.expo.app"), "https://abc.on.expo.app/assets/icon.png")
  }

  func testKeepsAnAbsoluteIconUrl() {
    XCTAssertEqual(resolvedIconUrl("https://example.com/icon.png?v=1", manifestUrl: "http://10.0.0.5:8081"), "https://example.com/icon.png?v=1")
  }

  func testLeavesAManifestWithoutAnIconUrlAlone() {
    let manifest: [String: Any] = ["extra": ["expoClient": ["name": "App"]]]
    let resolved = ApiUtil.manifestJSONByResolvingIconUrl(manifest, relativeTo: URL(string: "http://10.0.0.5:8081"))
    XCTAssertEqual(resolved as NSDictionary, manifest as NSDictionary)
    XCTAssertTrue(ApiUtil.manifestJSONByResolvingIconUrl([:], relativeTo: nil).isEmpty)
  }
}
