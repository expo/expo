// Copyright 2026-present 650 Industries. All rights reserved.

import CoreMedia
import ExpoModulesJSI
import Testing

@testable import ExpoModulesCore

@ExpoModule
private final class CodableCMTimeModule: Module {
  @JS
  func double(time: CMTime) -> CMTime {
    return CMTimeMultiply(time, multiplier: 2)
  }

  @JS
  func invalid() -> CMTime {
    return .invalid
  }
}

@Suite("JavaScriptCodable+CMTime")
@JavaScriptActor
private struct JavaScriptCodableCMTimeTests {
  let appContext: AppContext

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() {
    appContext = AppContext.create()
    appContext.moduleRegistry.register(module: CodableCMTimeModule(appContext: appContext), name: nil)
  }

  @Test
  func `converts a @JS argument and result as seconds`() throws {
    let runtime = try runtime
    #expect(try runtime.eval("expo.modules.CodableCMTimeModule.double(1.25)").asDouble() == 2.5)
  }

  @Test(arguments: [1.5, 0.1, 3_600.123456789])
  func `decodes a number of seconds without a rounding error`(seconds: Double) throws {
    let runtime = try runtime
    #expect(try CMTime.decode(runtime.eval("\(seconds)"), in: runtime).seconds == seconds)
  }

  @Test
  func `encodes an invalid time as NaN`() throws {
    let runtime = try runtime
    #expect(try runtime.eval("Number.isNaN(expo.modules.CodableCMTimeModule.invalid())").asBool() == true)
  }

  @Test
  func `throws ConvertingException for a value that isn't a number`() throws {
    let runtime = try runtime
    #expect(throws: Conversions.ConvertingException<CMTime>.self) {
      try CMTime.decode(runtime.eval("'1.5'"), in: runtime)
    }
  }
}
