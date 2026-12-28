// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest
@testable import Expo_Go

final class UpdateLaunchURLTests: XCTestCase {
  func testKeepsPermalinksOnEASUpdateHosts() {
    for url in ["https://u.expo.dev/update/abc", "https://staging-u.expo.dev/update/abc"] {
      XCTAssertEqual(updateLaunchURL(permalink: url), url)
    }
  }

  func testOpensProxiedUpdatesOnTheEASUpdateHost() {
    XCTAssertEqual(updateLaunchURL(permalink: "https://updates.example.com/update/abc"), "https://u.expo.dev/update/abc")
    XCTAssertEqual(updateLaunchURL(permalink: "https://updates.example.com:8443/update/abc"), "https://u.expo.dev/update/abc")
  }
}
