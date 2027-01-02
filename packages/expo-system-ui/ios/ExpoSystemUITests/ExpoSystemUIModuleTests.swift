// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Testing

@testable import ExpoModulesCore
@testable import ExpoSystemUI

@Suite("ExpoSystemUIModule")
@JavaScriptActor
struct ExpoSystemUIModuleTests {
  let appContext: AppContext
  let runtime: ExpoRuntime

  init() throws {
    appContext = TestAppContext()
    runtime = try appContext.runtime
    appContext.moduleRegistry.register(module: ExpoSystemUIModule(appContext: appContext), name: nil)
  }

  // The test bundle has no app window, so there is no background color to read.
  @Test
  func `getBackgroundColorAsync resolves to null without a window`() async throws {
    let isNull = try await runtime.execute {
      try await runtime.evalAsync("expo.modules.ExpoSystemUI.getBackgroundColorAsync()").isNull()
    }
    #expect(isNull)
  }

  @Test
  func `setBackgroundColorAsync resolves for null`() async throws {
    let isUndefined = try await runtime.execute {
      try await runtime.evalAsync("expo.modules.ExpoSystemUI.setBackgroundColorAsync(null)").isUndefined()
    }
    #expect(isUndefined)
  }

  @Test
  @MainActor
  func `setBackgroundColorAsync saves the color in the user defaults of the app context`() async throws {
    let suiteName = "ExpoSystemUITests-\(UUID().uuidString)"
    let userDefaults = try #require(UserDefaults(suiteName: suiteName))
    defer { userDefaults.removePersistentDomain(forName: suiteName) }
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suiteName)
    let scopedAppContext = AppContext(
      config: AppContextConfig(
        scopedDocumentDirectory: directory,
        cacheDirectory: directory,
        applicationSupportDirectory: directory,
        temporaryDirectory: directory,
        userDefaults: userDefaults,
        keychainServicePrefix: ""
      )
    )
    let module = ExpoSystemUIModule(appContext: scopedAppContext)

    await module.setBackgroundColorAsync(color: 0x123456)

    #expect(userDefaults.integer(forKey: "ExpoSystemUI.backgroundColor") == 0x123456)
  }

  @Test
  @MainActor
  func `setBackgroundColorAsync removes the saved color for null`() async throws {
    let suiteName = "ExpoSystemUITests-\(UUID().uuidString)"
    let userDefaults = try #require(UserDefaults(suiteName: suiteName))
    defer { userDefaults.removePersistentDomain(forName: suiteName) }
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suiteName)
    let scopedAppContext = AppContext(
      config: AppContextConfig(
        scopedDocumentDirectory: directory,
        cacheDirectory: directory,
        applicationSupportDirectory: directory,
        temporaryDirectory: directory,
        userDefaults: userDefaults,
        keychainServicePrefix: ""
      )
    )
    let module = ExpoSystemUIModule(appContext: scopedAppContext)
    userDefaults.set(0x123456, forKey: "ExpoSystemUI.backgroundColor")

    await module.setBackgroundColorAsync(color: nil)

    #expect(userDefaults.object(forKey: "ExpoSystemUI.backgroundColor") == nil)
  }
}
