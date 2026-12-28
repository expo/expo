// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Foundation
import Testing

@Suite("JavaScriptCodable+UUID")
@JavaScriptActor
struct JavaScriptCodableUUIDTests {
  let runtime = JavaScriptRuntime()
  let uuid = UUID(uuidString: "123E4567-E89B-12D3-A456-426614174000")!

  @Test
  func `decodes a lowercase UUID string`() throws {
    #expect(try UUID.decode(runtime.eval("'123e4567-e89b-12d3-a456-426614174000'"), in: runtime) == uuid)
  }

  @Test
  func `decodes an uppercase UUID string`() throws {
    #expect(try UUID.decode(runtime.eval("'123E4567-E89B-12D3-A456-426614174000'"), in: runtime) == uuid)
  }

  @Test
  func `throws for a string that isn't a UUID`() throws {
    let error = #expect(throws: JavaScriptValue.TypeError.self) {
      try UUID.decode(runtime.eval("'123e4567e89b12d3a456426614174000'"), in: runtime)
    }
    #expect(
      error?.description
        == "TypeError: Expected a UUID with hyphens, such as '123e4567-e89b-12d3-a456-426614174000', but got '123e4567e89b12d3a456426614174000'"
    )
  }

  @Test
  func `throws for a value that isn't a string`() throws {
    #expect(throws: JavaScriptValue.TypeError.self) {
      try UUID.decode(runtime.eval("42"), in: runtime)
    }
  }

  @Test
  func `encodes to a lowercase string`() throws {
    #expect(try UUID.encode(uuid, in: runtime).asString() == "123e4567-e89b-12d3-a456-426614174000")
  }

  @Test
  func `encodes into a slot`() throws {
    let encoded = try [UUID].encode([uuid], in: runtime)
    #expect(try encoded.asArray().getValue(at: 0).asString() == "123e4567-e89b-12d3-a456-426614174000")
  }
}
