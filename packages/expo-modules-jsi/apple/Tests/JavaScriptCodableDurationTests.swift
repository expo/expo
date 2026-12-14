// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Testing

@Suite("JavaScriptCodable+Duration")
@JavaScriptActor
struct JavaScriptCodableDurationTests {
  let runtime = JavaScriptRuntime()

  @Test
  func `decodes a number of seconds`() throws {
    #expect(try Duration.decode(runtime.eval("90"), in: runtime) == .seconds(90))
    #expect(try Duration.decode(runtime.eval("0.25"), in: runtime) == .milliseconds(250))
    #expect(try Duration.decode(runtime.eval("-1.5"), in: runtime) == .milliseconds(-1500))
  }

  @Test(arguments: ["NaN", "Infinity", "-Infinity", "1e19"])
  func `throws for a number out of range`(source: String) throws {
    #expect(throws: JavaScriptValue.TypeError.self) {
      try Duration.decode(runtime.eval(source), in: runtime)
    }
  }

  @Test
  func `throws for a value that isn't a number`() throws {
    #expect(throws: JavaScriptValue.TypeError.self) {
      try Duration.decode(runtime.eval("'10'"), in: runtime)
    }
  }

  @Test
  func `encodes to a number of seconds`() throws {
    #expect(try Duration.encode(.seconds(90), in: runtime).asDouble() == 90)
    #expect(try Duration.encode(.milliseconds(250), in: runtime).asDouble() == 0.25)
    #expect(try Duration.encode(.milliseconds(-1500), in: runtime).asDouble() == -1.5)
  }

  @Test
  func `encodes into a slot`() throws {
    let encoded = try [Duration].encode([.milliseconds(1500)], in: runtime)
    #expect(try encoded.asArray().getValue(at: 0).asDouble() == 1.5)
  }
}
