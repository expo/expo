// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import SwiftUI
import Testing

@testable import ExpoModulesCore

@ExpoModule
private final class CodableUnitPointModule: Module {
  @JS
  func mirror(point: UnitPoint) -> UnitPoint {
    return UnitPoint(x: 1 - point.x, y: 1 - point.y)
  }
}

@Suite("JavaScriptCodable+UnitPoint")
@JavaScriptActor
private struct JavaScriptCodableUnitPointTests {
  let appContext: AppContext

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() {
    appContext = AppContext.create()
    appContext.moduleRegistry.register(module: CodableUnitPointModule(appContext: appContext), name: nil)
  }

  @Test
  func `converts a @JS argument and result`() throws {
    let runtime = try runtime
    try runtime.eval("result = expo.modules.CodableUnitPointModule.mirror({ x: 0.25, y: 1 })")

    #expect(try runtime.eval("result.x").asDouble() == 0.75)
    #expect(try runtime.eval("result.y").asDouble() == 0)
  }

  @Test
  func `decodes from an array`() throws {
    let runtime = try runtime
    #expect(try UnitPoint.decode(runtime.eval("[0.5, 0.25]"), in: runtime) == UnitPoint(x: 0.5, y: 0.25))
  }

  @Test
  func `throws ConvertingException for a value that isn't a point`() throws {
    let runtime = try runtime
    #expect(throws: Conversions.ConvertingException<UnitPoint>.self) {
      try UnitPoint.decode(runtime.eval("({ x: 0.5 })"), in: runtime)
    }
  }
}
