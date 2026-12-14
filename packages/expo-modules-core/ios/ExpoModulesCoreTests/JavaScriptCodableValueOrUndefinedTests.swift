// Copyright 2026-present 650 Industries. All rights reserved.

import Testing
import ExpoModulesJSI

@testable import ExpoModulesCore

@ExpoModule
private final class CodableValueOrUndefinedModule: Module {
  @JS
  func describe(value: ValueOrUndefined<Int?>) -> String {
    switch value {
    case .undefined:
      return "undefined"
    case .value(nil):
      return "null"
    case .value(let number?):
      return "number:\(number)"
    }
  }

  @JS
  func describeTrailing(first: Int, second: ValueOrUndefined<String> = .undefined) -> String {
    switch second {
    case .undefined:
      return "\(first)"
    case .value(let string):
      return "\(first):\(string)"
    }
  }

  @JS
  func echo(value: ValueOrUndefined<Int?>) -> ValueOrUndefined<Int?> {
    return value
  }
}

@Suite("JavaScriptCodable+ValueOrUndefined")
@JavaScriptActor
private struct JavaScriptCodableValueOrUndefinedTests {
  let appContext: AppContext

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() {
    appContext = AppContext.create()
    appContext.moduleRegistry.register(module: CodableValueOrUndefinedModule(appContext: appContext), name: nil)
  }

  @Test
  func `decodes undefined, null and a value`() throws {
    let runtime = try runtime
    #expect(try runtime.eval("expo.modules.CodableValueOrUndefinedModule.describe(undefined)").asString() == "undefined")
    #expect(try runtime.eval("expo.modules.CodableValueOrUndefinedModule.describe(null)").asString() == "null")
    #expect(try runtime.eval("expo.modules.CodableValueOrUndefinedModule.describe(5)").asString() == "number:5")
  }

  @Test
  func `decodes a left-out trailing argument with the default value`() throws {
    let runtime = try runtime
    #expect(try runtime.eval("expo.modules.CodableValueOrUndefinedModule.describeTrailing(1)").asString() == "1")
    #expect(try runtime.eval("expo.modules.CodableValueOrUndefinedModule.describeTrailing(1, 'a')").asString() == "1:a")
  }

  @Test
  func `encodes undefined, null and a value`() throws {
    let runtime = try runtime
    #expect(try runtime.eval("expo.modules.CodableValueOrUndefinedModule.echo(undefined)").isUndefined() == true)
    #expect(try runtime.eval("expo.modules.CodableValueOrUndefinedModule.echo(null)").isNull() == true)
    #expect(try runtime.eval("expo.modules.CodableValueOrUndefinedModule.echo(5)").asInt() == 5)
  }

  @Test
  func `throws for a value that the inner type doesn't accept`() throws {
    let runtime = try runtime
    #expect(throws: (any Error).self) {
      try runtime.eval("expo.modules.CodableValueOrUndefinedModule.describe('five')")
    }
  }
}
