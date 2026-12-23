// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest

@testable import Expo_Go

class UrlUtilsTests: XCTestCase {
  func testNormalizeUrlKeepsThePathAndQueryWithoutADeepLink() {
    XCTAssertEqual(normalizeUrl("exp://127.0.0.1:8081"), "127.0.0.1:8081")
    XCTAssertEqual(normalizeUrl("exp://exp.host/@user/app"), "exp.host/@user/app")
    XCTAssertEqual(
      normalizeUrl("exp://u.expo.dev/id?channel-name=main&foo=bar"),
      "u.expo.dev/id?channel-name=main&foo=bar"
    )
  }

  func testNormalizeUrlIgnoresTheDeepLinkPathAndItsQuery() {
    XCTAssertEqual(normalizeUrl("exp://127.0.0.1:8081/--/run"), "127.0.0.1:8081")
    XCTAssertEqual(normalizeUrl("exp://127.0.0.1:8081/--/run?tests=basic"), "127.0.0.1:8081")
    XCTAssertEqual(normalizeUrl("exp://127.0.0.1:8081/--/run?tests=blur"), "127.0.0.1:8081")
  }

  func testNormalizeUrlKeepsTheProjectQueryAfterADeepLink() {
    XCTAssertEqual(
      normalizeUrl("exp://u.expo.dev/id/--/a?runtime-version=1.0.0&channel-name=main&tab=home"),
      normalizeUrl("exp://u.expo.dev/id?runtime-version=1.0.0&channel-name=main")
    )
    XCTAssertEqual(
      normalizeUrl("exp://u.expo.dev/id/--/a?snack=abc&snack-channel=ch1&tab=home"),
      normalizeUrl("exp://u.expo.dev/id?snack=abc&snack-channel=ch1")
    )
  }

  func testNormalizeUrlSeparatesChannelsOfTheSameProject() {
    XCTAssertNotEqual(
      normalizeUrl("exp://u.expo.dev/id/--/a?channel-name=main"),
      normalizeUrl("exp://u.expo.dev/id/--/a?channel-name=preview")
    )
    XCTAssertNotEqual(
      normalizeUrl("exp://exp.host/@user/app/--/a?release-channel=main"),
      normalizeUrl("exp://exp.host/@user/app/--/a?release-channel=staging")
    )
  }

  func testNormalizeUrlIgnoresADeepLinkSeparatorInTheQuery() {
    XCTAssertEqual(
      normalizeUrl("exp://127.0.0.1:8081?next=/--/run"),
      "127.0.0.1:8081?next=/--/run"
    )
  }
}
