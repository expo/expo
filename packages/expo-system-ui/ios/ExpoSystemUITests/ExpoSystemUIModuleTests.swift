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
  let colorKey = "ExpoSystemUI.backgroundColor"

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
  func `setBackgroundColorAsync saves the color`() async throws {
    defer { UserDefaults.standard.removeObject(forKey: colorKey) }
    try await runtime.execute {
      _ = try await runtime.evalAsync("expo.modules.ExpoSystemUI.setBackgroundColorAsync(4278190335)")
    }
    #expect(UserDefaults.standard.integer(forKey: colorKey) == 4278190335)
  }

  @Test
  func `setBackgroundColorAsync removes the saved color for null`() async throws {
    UserDefaults.standard.set(4278190335, forKey: colorKey)
    try await runtime.execute {
      _ = try await runtime.evalAsync("expo.modules.ExpoSystemUI.setBackgroundColorAsync(null)")
    }
    #expect(UserDefaults.standard.object(forKey: colorKey) == nil)
  }
}
