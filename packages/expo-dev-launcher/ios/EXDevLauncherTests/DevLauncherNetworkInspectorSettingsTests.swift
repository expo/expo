// Copyright 2015-present 650 Industries. All rights reserved.

import ExpoModulesCore
import XCTest

@testable import EXDevLauncher

final class DevLauncherNetworkInspectorSettingsTests: XCTestCase {
  func testEnabledWithoutInfoDictionary() {
    XCTAssertTrue(DevLauncherNetworkInspectorSettings.isEnabled(infoDictionary: nil))
  }

  func testEnabledWhenKeyIsMissing() {
    XCTAssertTrue(DevLauncherNetworkInspectorSettings.isEnabled(infoDictionary: [:]))
  }

  func testEnabledWhenKeyIsTrue() {
    XCTAssertTrue(
      DevLauncherNetworkInspectorSettings.isEnabled(infoDictionary: ["EXDevClientNetworkInspector": true]))
  }

  func testDisabledWhenKeyIsFalse() {
    XCTAssertFalse(
      DevLauncherNetworkInspectorSettings.isEnabled(infoDictionary: ["EXDevClientNetworkInspector": false]))
  }

  func testDisabledWhenKeyIsNumberZero() {
    XCTAssertFalse(
      DevLauncherNetworkInspectorSettings.isEnabled(
        infoDictionary: ["EXDevClientNetworkInspector": NSNumber(value: 0)]))
  }

  func testDebugBuildCompilesTheRealInterceptor() {
    XCTAssertTrue(DevLauncherNetworkInterceptor.conforms(to: ExpoRequestCdpInterceptorDelegate.self))
  }
}
