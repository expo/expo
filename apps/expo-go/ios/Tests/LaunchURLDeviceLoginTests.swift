// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest
@testable import Expo_Go

final class LaunchURLDeviceLoginTests: XCTestCase {
  private let signInURL = "exp://10.0.0.5:8081/?__expo_device_code=abc&__expo_device_match=42&__expo_device_client=expo-go"

  private func url(_ string: String) throws -> URL {
    try XCTUnwrap(URL(string: string))
  }

  override func tearDown() {
    _ = LaunchURLDeviceLogin.take()
    super.tearDown()
  }

  func testParsesTheThreeParams() throws {
    XCTAssertEqual(
      LaunchURLDeviceLoginRequest.parse(try url(signInURL)),
      LaunchURLDeviceLoginRequest(deviceCode: "abc", matchValue: "42")
    )
  }

  func testRejectsAMissingOrEmptyParamAndAnotherClient() throws {
    let rejected = [
      "exp://10.0.0.5:8081/",
      "exp://10.0.0.5:8081/?__expo_device_code=abc&__expo_device_client=expo-go",
      "exp://10.0.0.5:8081/?__expo_device_code=abc&__expo_device_match=42",
      "exp://10.0.0.5:8081/?__expo_device_code=&__expo_device_match=42&__expo_device_client=expo-go",
      "exp://10.0.0.5:8081/?__expo_device_code=abc&__expo_device_match=42&__expo_device_client=expo-cli"
    ]
    for string in rejected {
      XCTAssertNil(LaunchURLDeviceLoginRequest.parse(try url(string)), string)
    }
  }

  // The tests run on a simulator, where `capture` is active.
  func testTheCapturedRequestIsTakenOnce() throws {
    LaunchURLDeviceLogin.capture(from: try url(signInURL))

    XCTAssertEqual(LaunchURLDeviceLogin.take(), LaunchURLDeviceLoginRequest(deviceCode: "abc", matchValue: "42"))
    XCTAssertNil(LaunchURLDeviceLogin.take())
  }

  func testAURLWithoutTheParamsClearsAnEarlierRequest() throws {
    LaunchURLDeviceLogin.capture(from: try url(signInURL))
    LaunchURLDeviceLogin.capture(from: try url("exp://10.0.0.5:8081/"))

    XCTAssertNil(LaunchURLDeviceLogin.take())
  }

  func testResolvingALaunchURLCapturesTheRequestAndRemovesTheParams() throws {
    let resolved = EXKernelLinkingManager.resolveLaunchUrl(try url(signInURL))

    XCTAssertNil(URLComponents(url: resolved, resolvingAgainstBaseURL: false)?.queryItems?.first)
    XCTAssertEqual(LaunchURLDeviceLogin.take(), LaunchURLDeviceLoginRequest(deviceCode: "abc", matchValue: "42"))
  }
}
