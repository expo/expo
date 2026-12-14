// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Foundation
import Testing

/// Decodes through the `JavaScriptBorrowedValue` overloads, and through `withBorrowedValue(in:_:)` from an
/// owning value.
@Suite("JavaScriptDecodable borrowed decode")
@JavaScriptActor
struct JavaScriptBorrowedDecodeTests {
  let runtime = JavaScriptRuntime()

  private func borrowed<T: JavaScriptDecodable>(_ type: T.Type, from source: String) throws -> T {
    let value = try runtime.eval(source)
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    buffer.emplace(value, at: 0)
    return try T.decode(buffer.borrowedValue(at: 0), in: runtime)
  }

  // MARK: - withBorrowedValue

  @Test
  func `withBorrowedValue borrows the value it is called on`() throws {
    let number = try runtime.eval("42")
    #expect(number.withBorrowedValue(in: runtime) { $0.getDouble() } == 42)

    let string = try runtime.eval("'text'")
    #expect(string.withBorrowedValue(in: runtime) { $0.getString() } == "text")

    let object = try runtime.eval("({ answer: 42 })")
    let answer = try object.withBorrowedValue(in: runtime) {
      try $0.asObject(in: runtime).getProperty("answer").asInt()
    }
    #expect(answer == 42)
  }

  @Test
  func `withBorrowedValue works for a value without a runtime`() {
    let value = JavaScriptValue.number(1.5)
    #expect(value.withBorrowedValue(in: runtime) { $0.getDouble() } == 1.5)
  }

  // MARK: - Default owning decode

  @Test
  func `a type that only decodes borrowed values also decodes owning ones`() throws {
    let value = try runtime.eval("7")
    #expect(try BorrowedOnly.decode(value, in: runtime) == BorrowedOnly(number: 7))
  }

  // MARK: - Containers

  @Test
  func `Array decodes an array and arrayizes a scalar`() throws {
    #expect(try borrowed([Int].self, from: "[1, 2, 3]") == [1, 2, 3])
    #expect(try borrowed([Int].self, from: "4") == [4])
  }

  @Test
  func `Dictionary decodes an object and skips undefined properties`() throws {
    #expect(try borrowed([String: Int].self, from: "({ a: 1, b: undefined })") == ["a": 1])
    #expect(throws: (any Error).self) {
      _ = try borrowed([String: Int].self, from: "42")
    }
  }

  @Test
  func `Date decodes a number, a string and a Date`() throws {
    #expect(try borrowed(Date.self, from: "1000") == Date(timeIntervalSince1970: 1))
    #expect(try borrowed(Date.self, from: "'1970-01-01T00:00:02Z'") == Date(timeIntervalSince1970: 2))
    #expect(try borrowed(Date.self, from: "new Date(3000)") == Date(timeIntervalSince1970: 3))
    #expect(throws: (any Error).self) {
      _ = try borrowed(Date.self, from: "true")
    }
    #expect(throws: (any Error).self) {
      _ = try borrowed(Date.self, from: "({ getTime() { return 0 } })")
    }
    #expect(throws: (any Error).self) {
      _ = try borrowed(Date.self, from: "'not a date'")
    }
  }

  @Test
  func `Date decodes the same from an owning value`() throws {
    #expect(try Date.decode(runtime.eval("1000"), in: runtime) == Date(timeIntervalSince1970: 1))
    #expect(try Date.decode(runtime.eval("'1970-01-01T00:00:02Z'"), in: runtime) == Date(timeIntervalSince1970: 2))
    #expect(try Date.decode(runtime.eval("new Date(3000)"), in: runtime) == Date(timeIntervalSince1970: 3))
  }

  // MARK: - Values without an owning copy

  @Test
  func `wide integers decode a borrowed BigInt`() throws {
    #expect(try borrowed(Int64.self, from: "-9007199254740993n") == -9_007_199_254_740_993)
    #expect(try borrowed(UInt64.self, from: "18446744073709551615n") == UInt64.max)
  }

  @Test
  func `decodeAny decodes a borrowed BigInt`() throws {
    let value = try runtime.eval("42n")
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    buffer.emplace(value, at: 0)
    #expect(try JavaScriptValue.decodeAny(buffer.borrowedValue(at: 0), in: runtime) as? Int64 == 42)
  }

  @Test
  func `Set decodes a borrowed Set, an array and a scalar`() throws {
    #expect(try borrowed(Set<Int>.self, from: "new Set([1, 2, 3])") == [1, 2, 3])
    #expect(try borrowed(Set<Int>.self, from: "[1, 2, 2]") == [1, 2])
    #expect(try borrowed(Set<Int>.self, from: "7") == [7])
  }
}

/// Implements only the borrowed decode, so its owning decode is the protocol default.
private struct BorrowedOnly: JavaScriptDecodable, Equatable {
  let number: Double

  @JavaScriptActor
  static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> BorrowedOnly
  {
    return BorrowedOnly(number: try value.asDouble())
  }
}
