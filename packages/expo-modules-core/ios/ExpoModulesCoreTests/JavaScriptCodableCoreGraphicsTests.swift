// Copyright 2026-present 650 Industries. All rights reserved.

import CoreGraphics
import ExpoModulesJSI
import Testing

@testable import ExpoModulesCore

@ExpoModule
private final class CodableCoreGraphicsModule: Module {
  @JS
  func offset(rect: CGRect, by vector: CGVector) -> CGRect {
    return rect.offsetBy(dx: vector.dx, dy: vector.dy)
  }

  @JS
  func origin(of rect: CGRect) -> CGPoint {
    return rect.origin
  }

  @JS
  func size(of rect: CGRect) -> CGSize {
    return rect.size
  }
}

@Suite("JavaScriptCodable+CoreGraphics")
@JavaScriptActor
private struct JavaScriptCodableCoreGraphicsTests {
  let appContext: AppContext

  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() {
    appContext = AppContext.create()
    appContext.moduleRegistry.register(module: CodableCoreGraphicsModule(appContext: appContext), name: nil)
  }

  // MARK: - @JS functions

  @Test
  func `converts @JS arguments and results from objects`() throws {
    let runtime = try runtime
    let result = try runtime.eval(
      "JSON.stringify(expo.modules.CodableCoreGraphicsModule.offset({ x: 1, y: 2, width: 3, height: 4 }, { dx: 10, dy: 20 }))"
    )
    #expect(try result.asString() == #"{"x":11,"y":22,"width":3,"height":4}"#)
  }

  @Test
  func `converts @JS arguments from arrays`() throws {
    let runtime = try runtime
    let result = try runtime.eval(
      "JSON.stringify(expo.modules.CodableCoreGraphicsModule.offset([1, 2, 3, 4], [10, 20]))"
    )
    #expect(try result.asString() == #"{"x":11,"y":22,"width":3,"height":4}"#)
  }

  @Test
  func `encodes CGPoint and CGSize results`() throws {
    let runtime = try runtime
    #expect(
      try runtime.eval("JSON.stringify(expo.modules.CodableCoreGraphicsModule.origin([1.5, -2, 3, 4]))").asString()
        == #"{"x":1.5,"y":-2}"#
    )
    #expect(
      try runtime.eval("JSON.stringify(expo.modules.CodableCoreGraphicsModule.size([1, 2, 3, 4]))").asString()
        == #"{"width":3,"height":4}"#
    )
  }

  // MARK: - Decoding

  @Test
  func `decodes each type from an object and from an array`() throws {
    let runtime = try runtime
    #expect(try CGPoint.decode(runtime.eval("({ x: 1, y: 2 })"), in: runtime) == CGPoint(x: 1, y: 2))
    #expect(try CGPoint.decode(runtime.eval("[1, 2]"), in: runtime) == CGPoint(x: 1, y: 2))
    #expect(try CGSize.decode(runtime.eval("({ width: 1, height: 2 })"), in: runtime) == CGSize(width: 1, height: 2))
    #expect(try CGSize.decode(runtime.eval("[1, 2]"), in: runtime) == CGSize(width: 1, height: 2))
    #expect(try CGVector.decode(runtime.eval("({ dx: 1, dy: 2 })"), in: runtime) == CGVector(dx: 1, dy: 2))
    #expect(try CGVector.decode(runtime.eval("[1, 2]"), in: runtime) == CGVector(dx: 1, dy: 2))
  }

  @Test(arguments: ["42", "[1, 2, 3]", "({ x: 1 })", "[1, 'two']", "({ x: 1, y: '2' })"])
  func `throws ConvertingException for a value that isn't a point`(source: String) throws {
    let runtime = try runtime
    #expect(throws: Conversions.ConvertingException<CGPoint>.self) {
      try CGPoint.decode(runtime.eval(source), in: runtime)
    }
  }

  // MARK: - Encoding

  @Test
  func `encodes the standardized CGRect`() throws {
    let runtime = try runtime
    let encoded = try CGRect.encode(CGRect(x: 10, y: 10, width: -4, height: 5), in: runtime)
    try runtime.global().setProperty("rect", value: encoded)

    #expect(try runtime.eval("JSON.stringify(rect)").asString() == #"{"x":6,"y":10,"width":4,"height":5}"#)
  }

  @Test
  func `round-trips CGRect in an array`() throws {
    let runtime = try runtime
    let rects = [CGRect(x: 0, y: 0, width: 1, height: 1), CGRect(x: 2, y: 3, width: 4, height: 5)]
    let encoded = try [CGRect].encode(rects, in: runtime)

    #expect(try [CGRect].decode(encoded, in: runtime) == rects)
  }
}
