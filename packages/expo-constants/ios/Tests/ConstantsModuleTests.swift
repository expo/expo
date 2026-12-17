// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Foundation
import Testing

@testable import EXConstants
@testable import ExpoModulesCore

@Suite("ConstantsModule")
@JavaScriptActor
struct ConstantsModuleTests {
  let appContext: AppContext
  let runtime: ExpoRuntime

  init() throws {
    appContext = TestAppContext()
    appContext.constants = HostConstants()
    runtime = try appContext.runtime
    appContext.moduleRegistry.register(module: ConstantsModule(appContext: appContext), name: nil)
  }

  @Test
  func `exposes the constants that the host provides, and undefined for the others`() async throws {
    let json = try await runtime.execute {
      try runtime.eval(
        """
        (({ ViewPrototypes, systemFonts, ...constants }) => JSON.stringify(constants))(expo.modules.ExponentConstants)
        """
      ).asString()
    }
    let constants = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? NSDictionary

    #expect(
      constants == [
        "appOwnership": "expo",
        "debugMode": true,
        "executionEnvironment": "storeClient",
        "isDetached": false,
        "isHeadless": false,
        "linkingUri": NSNull(),
        "manifest": ["name": "app", "extra": ["enabled": true]],
        "platform": ["ios": ["buildNumber": NSNull()]],
        "sessionId": "session",
        "statusBarHeight": 47,
        "supportedExpoSdks": ["59.0.0"],
      ]
    )
  }

  @Test
  func `systemFonts lists the fonts of the device`() async throws {
    let systemFonts = try await runtime.execute {
      try runtime.eval("expo.modules.ExponentConstants.systemFonts").asArray().map { try $0.asString() }
    }

    #expect(systemFonts.contains("Helvetica"))
    #expect(systemFonts.contains("Helvetica-Bold"))
  }

  @Test
  func `getWebViewUserAgentAsync resolves to the user agent of a web view`() async throws {
    let userAgent = try await runtime.execute {
      try await runtime.evalAsync("expo.modules.ExponentConstants.getWebViewUserAgentAsync()").asString()
    }

    #expect(userAgent.contains("AppleWebKit"))
  }
}

// Returns Objective-C values, the same as the constants service of a host such as Expo Go.
private final class HostConstants: NSObject, EXConstantsInterface {
  func constants() -> [AnyHashable: Any]! {
    return [
      "appOwnership": "expo",
      "debugMode": NSNumber(value: true),
      "executionEnvironment": "storeClient",
      "isDetached": NSNumber(value: false),
      "isHeadless": NSNumber(value: false),
      "linkingUri": NSNull(),
      "manifest": ["name": "app", "extra": ["enabled": NSNumber(value: true)]],
      "platform": ["ios": ["buildNumber": NSNull()]],
      "sessionId": "session",
      "statusBarHeight": NSNumber(value: 47.0),
      "supportedExpoSdks": ["59.0.0"],
    ]
  }
}
