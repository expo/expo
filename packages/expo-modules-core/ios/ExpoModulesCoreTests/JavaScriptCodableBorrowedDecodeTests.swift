// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Testing

@testable import ExpoModulesCore

/// Decodes the core types through the `JavaScriptBorrowedValue` overload.
@Suite("JavaScriptDecodable borrowed decode in core")
@JavaScriptActor
struct JavaScriptCodableBorrowedDecodeTests {
  let appContext = AppContext.create()

  private func borrowed<T: JavaScriptDecodable>(_ type: T.Type, from source: String) throws -> T {
    let runtime = try appContext.runtime
    let value = try runtime.eval(source)
    let buffer = JavaScriptValuesBuffer.copying(in: runtime, values: [JavaScriptValue.Ref(value)])
    return try T.decode(buffer.borrowedValue(at: 0), in: runtime)
  }

  @Test
  func `decodes a record`() throws {
    #expect(try borrowed(BorrowedPoint.self, from: "({ x: 1, y: 2 })") == BorrowedPoint(x: 1, y: 2))
    #expect(throws: (any Error).self) {
      _ = try borrowed(BorrowedPoint.self, from: "42")
    }
  }

  @Test
  func `decodes an array of records`() throws {
    #expect(try borrowed([BorrowedPoint].self, from: "[{ x: 1 }, { y: 2 }]") == [BorrowedPoint(x: 1, y: 0), BorrowedPoint(x: 0, y: 2)])
  }

  @Test
  func `decodes an enum through its raw value`() throws {
    #expect(try borrowed(BorrowedEnum.self, from: "'second'") == .second)
    #expect(throws: (any Error).self) {
      _ = try borrowed(BorrowedEnum.self, from: "'third'")
    }
  }
}

@Record
private struct BorrowedPoint: Equatable {
  var x: Double = 0
  var y: Double = 0
}

private enum BorrowedEnum: String, Enumerable {
  case first
  case second
}
