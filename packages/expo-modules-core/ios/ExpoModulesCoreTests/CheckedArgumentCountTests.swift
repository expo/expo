// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Testing

@testable import ExpoModulesCore

@Suite("JavaScriptValuesBuffer._checkedArgumentCount")
@JavaScriptActor
struct CheckedArgumentCountTests {
  let appContext = AppContext.create()

  private func checkedArgumentCount(_ sources: [String], required: Int, maximum: Int) throws -> Int {
    let runtime = try appContext.runtime
    let values = try sources.map { JavaScriptValue.Ref(try runtime.eval($0)) }
    let arguments = JavaScriptValuesBuffer.copying(in: runtime, values: values)
    return try arguments._checkedArgumentCount(functionName: "test", required: required, maximum: maximum)
  }

  @Test
  func `counts every argument when the last one isn't undefined`() throws {
    #expect(try checkedArgumentCount(["1", "2"], required: 1, maximum: 2) == 2)
    #expect(try checkedArgumentCount(["1", "null"], required: 1, maximum: 2) == 2)
  }

  @Test
  func `leaves out trailing undefined arguments`() throws {
    #expect(try checkedArgumentCount(["1", "undefined"], required: 1, maximum: 2) == 1)
    #expect(try checkedArgumentCount(["1", "undefined", "undefined"], required: 1, maximum: 3) == 1)
    #expect(try checkedArgumentCount(["undefined"], required: 0, maximum: 1) == 0)
  }

  @Test
  func `keeps an undefined argument before a passed argument`() throws {
    #expect(try checkedArgumentCount(["1", "undefined", "3"], required: 1, maximum: 3) == 3)
  }

  @Test
  func `keeps the required arguments when they are undefined`() throws {
    #expect(try checkedArgumentCount(["undefined", "undefined"], required: 1, maximum: 2) == 1)
    #expect(try checkedArgumentCount(["undefined"], required: 1, maximum: 1) == 1)
  }

  @Test
  func `throws when the number of arguments is out of range`() throws {
    #expect(throws: Exceptions.ArgumentsRangeMismatch.self) {
      try checkedArgumentCount([], required: 1, maximum: 2)
    }
    #expect(throws: Exceptions.ArgumentsRangeMismatch.self) {
      try checkedArgumentCount(["1", "2", "3"], required: 1, maximum: 2)
    }
  }
}
