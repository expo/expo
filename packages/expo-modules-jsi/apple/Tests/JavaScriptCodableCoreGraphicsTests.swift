// Copyright 2026-present 650 Industries. All rights reserved.

import CoreGraphics
import ExpoModulesJSI
import Testing

@Suite("JavaScriptCodable+CoreGraphics")
@JavaScriptActor
struct JavaScriptCodableCoreGraphicsTests {
  let runtime = JavaScriptRuntime()

  // MARK: - Decode

  @Test
  func `decodes CGPoint from an object`() throws {
    let point = try CGPoint.decode(runtime.eval("({ x: 1.5, y: -2 })"), in: runtime)
    #expect(point == CGPoint(x: 1.5, y: -2))
  }

  @Test
  func `decodes CGPoint from an array`() throws {
    let point = try CGPoint.decode(runtime.eval("[3, 4]"), in: runtime)
    #expect(point == CGPoint(x: 3, y: 4))
  }

  @Test
  func `decodes CGSize from an object and from an array`() throws {
    #expect(try CGSize.decode(runtime.eval("({ width: 10, height: 20 })"), in: runtime) == CGSize(width: 10, height: 20))
    #expect(try CGSize.decode(runtime.eval("[10, 20]"), in: runtime) == CGSize(width: 10, height: 20))
  }

  @Test
  func `decodes CGVector from an object and from an array`() throws {
    #expect(try CGVector.decode(runtime.eval("({ dx: 1, dy: 2 })"), in: runtime) == CGVector(dx: 1, dy: 2))
    #expect(try CGVector.decode(runtime.eval("[1, 2]"), in: runtime) == CGVector(dx: 1, dy: 2))
  }

  @Test
  func `decodes CGRect from an object and from an array`() throws {
    let expected = CGRect(x: 1, y: 2, width: 3, height: 4)
    #expect(try CGRect.decode(runtime.eval("({ x: 1, y: 2, width: 3, height: 4 })"), in: runtime) == expected)
    #expect(try CGRect.decode(runtime.eval("[1, 2, 3, 4]"), in: runtime) == expected)
  }

  @Test
  func `decodes through the borrowed-value overload`() throws {
    let value = try runtime.eval("({ x: 5, y: 6 })")
    let buffer = JavaScriptValuesBuffer.copying(in: runtime, values: [JavaScriptValue.Ref(value)])
    #expect(try CGPoint.decode(buffer.borrowedValue(at: 0), in: runtime) == CGPoint(x: 5, y: 6))
  }

  @Test
  func `throws for a value that isn't an object`() throws {
    let error = #expect(throws: JavaScriptValue.TypeError.self) {
      try CGPoint.decode(runtime.eval("42"), in: runtime)
    }
    #expect(error?.description == "TypeError: Value cannot be represented as CGPoint")
  }

  @Test
  func `throws for an array of the wrong length`() throws {
    let error = #expect(throws: JavaScriptValue.TypeError.self) {
      try CGRect.decode(runtime.eval("[1, 2]"), in: runtime)
    }
    #expect(error?.description == "TypeError: Expected an array of 4 numbers for 'CGRect', but got 2 elements")
  }

  @Test
  func `throws for a missing field and names the field`() throws {
    let error = #expect(throws: JavaScriptValue.TypeError.self) {
      try CGSize.decode(runtime.eval("({ width: 1 })"), in: runtime)
    }
    #expect(error?.description == "TypeError: Value cannot be represented as Double (path: height)")
  }

  @Test
  func `throws for an array element that isn't a number and names the index`() throws {
    let error = #expect(throws: JavaScriptValue.TypeError.self) {
      try CGPoint.decode(runtime.eval("[1, 'two']"), in: runtime)
    }
    #expect(error?.description == "TypeError: Value cannot be represented as Double (path: [1])")
  }

  // MARK: - Encode

  @Test
  func `encodes CGPoint to an object`() throws {
    let object = try CGPoint.encode(CGPoint(x: 1.5, y: -2), in: runtime).asObject()
    #expect(object.getPropertyNames() == ["x", "y"])
    #expect(try object.getProperty("x").asDouble() == 1.5)
    #expect(try object.getProperty("y").asDouble() == -2)
  }

  @Test
  func `encodes CGSize to an object`() throws {
    let object = try CGSize.encode(CGSize(width: 10, height: 20), in: runtime).asObject()
    #expect(object.getPropertyNames() == ["width", "height"])
    #expect(try object.getProperty("width").asDouble() == 10)
    #expect(try object.getProperty("height").asDouble() == 20)
  }

  @Test
  func `encodes CGVector to an object`() throws {
    let object = try CGVector.encode(CGVector(dx: 1, dy: 2), in: runtime).asObject()
    #expect(object.getPropertyNames() == ["dx", "dy"])
    #expect(try object.getProperty("dx").asDouble() == 1)
    #expect(try object.getProperty("dy").asDouble() == 2)
  }

  @Test
  func `encodes the standardized CGRect`() throws {
    let object = try CGRect.encode(CGRect(x: 10, y: 10, width: -4, height: 5), in: runtime).asObject()
    #expect(object.getPropertyNames() == ["x", "y", "width", "height"])
    #expect(try object.getProperty("x").asDouble() == 6)
    #expect(try object.getProperty("y").asDouble() == 10)
    #expect(try object.getProperty("width").asDouble() == 4)
    #expect(try object.getProperty("height").asDouble() == 5)
  }

  @Test
  func `round-trips CGRect in an array`() throws {
    let rects = [CGRect(x: 0, y: 0, width: 1, height: 1), CGRect(x: 2, y: 3, width: 4, height: 5)]
    let encoded = try [CGRect].encode(rects, in: runtime)
    #expect(try [CGRect].decode(encoded, in: runtime) == rects)
  }
}
