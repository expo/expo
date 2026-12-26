// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest
@testable import Expo_Go

final class AppLoaderRequestHeadersTests: XCTestCase {
  override func setUp() {
    super.setUp()
    SessionStore.shared.removeAll()
  }

  override func tearDown() {
    SessionStore.shared.removeAll()
    super.tearDown()
  }

  private func headers(_ selector: String, for manifestUrl: String) throws -> [String: String] {
    let loaderClass = try XCTUnwrap(NSClassFromString("EXAppLoaderExpoUpdates") as? NSObject.Type)
    let loader = loaderClass.init()
    loader.setValue(URL(string: manifestUrl), forKey: "manifestUrl")
    let headers = loader.perform(NSSelectorFromString(selector))?.takeUnretainedValue() as? [String: String]
    return try XCTUnwrap(headers)
  }

  private func sessionHeader(for manifestUrl: String) throws -> String? {
    return try headers("_manifestRequestHeaders", for: manifestUrl)["Expo-Session"]
  }

  func testKeepsTheSessionOutOfTheStoredHeaders() throws {
    SessionStore.shared.add(sessionSecret: "secret")

    XCTAssertNil(try headers("_requestHeaders", for: "exp://u.expo.dev/project")["Expo-Session"])
  }

  func testSendsTheSessionToEASUpdate() throws {
    SessionStore.shared.add(sessionSecret: "secret")

    for url in ["exp://u.expo.dev/project", "exps://u.expo.dev/project", "https://staging-u.expo.dev/project"] {
      XCTAssertEqual(try sessionHeader(for: url), "secret", url)
    }
  }

  func testOmitsTheSessionForOtherURLs() throws {
    SessionStore.shared.add(sessionSecret: "secret")

    for url in [
      "exp://192.168.1.10:8081",
      "exps://abc-anonymous-8081.exp.direct",
      "https://updates.example.com/manifest",
      "http://u.expo.dev/project",
      "https://u.expo.dev.example.com/project",
      "https://u.expo.dev@example.com/project"
    ] {
      XCTAssertNil(try sessionHeader(for: url), url)
    }
  }

  func testKeepsTheSessionOnlyForRedirectsToEASUpdate() throws {
    for (url, expected) in [("https://u.expo.dev/other", "secret"), ("https://example.com", nil), ("http://u.expo.dev/other", nil)] {
      var request = URLRequest(url: try XCTUnwrap(URL(string: url)))
      request.setValue("secret", forHTTPHeaderField: "Expo-Session")
      request.setValue("ios", forHTTPHeaderField: "Exponent-Platform")

      let redirected = ApiUtil.redirectRequest(request)

      XCTAssertEqual(redirected.value(forHTTPHeaderField: "Expo-Session"), expected, url)
      XCTAssertEqual(redirected.value(forHTTPHeaderField: "Exponent-Platform"), "ios", url)
    }
  }

  func testOmitsTheSessionWhenSignedOut() throws {
    XCTAssertNil(try sessionHeader(for: "exp://u.expo.dev/project"))
  }
}
