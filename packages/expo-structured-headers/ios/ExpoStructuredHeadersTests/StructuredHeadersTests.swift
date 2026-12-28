// Copyright 2021-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoStructuredHeaders

@Suite("StructuredHeaders")
struct StructuredHeadersTests {
  @Test
  func `serializes decimals preserving leading fractional zeros`() throws {
    let cases: [(Int64, String)] = [
      (0, "0.0"),
      (50, "0.05"),
      (5, "0.005"),
      (1020, "1.02"),
      (-1, "-0.001"),
      (-50, "-0.05"),
      (500, "0.5"),
      (1230, "1.23"),
      (999_999_999_999_999, "999999999999.999"),
      (-999_999_999_999_999, "-999999999999.999")
    ]
    for (scaled, expected) in cases {
      let decimal = try StructuredDecimal(scaledValue: scaled)
      #expect(try StructuredItem.decimal(decimal).serialize() == expected)
    }
  }

  @Test
  func `rounds decimals using round-half-to-even`() throws {
    #expect(try StructuredDecimal(1.0005).scaledValue == 1000)
    #expect(try StructuredDecimal(1.0015).scaledValue == 1002)
    #expect(try StructuredDecimal(2.0005).scaledValue == 2000)
    #expect(try StructuredDecimal(2.0015).scaledValue == 2002)
    #expect(try StructuredDecimal(1.0009).scaledValue == 1001)
    #expect(try StructuredDecimal(-0.0).scaledValue == 0)
    #expect(try StructuredDecimal(1e-200).scaledValue == 0)
    #expect(try StructuredDecimal(Decimal(string: "1.0005") ?? 0).scaledValue == 1000)
    #expect(try StructuredDecimal(Decimal(string: "1.0015") ?? 0).scaledValue == 1002)
    #expect(try StructuredDecimal(Decimal(string: "2.0005") ?? 0).scaledValue == 2000)
  }

  @Test
  func `rejects out-of-range and non-finite decimals`() {
    #expect(throws: StructuredHeadersError.self) {
      _ = try StructuredDecimal(scaledValue: 1_000_000_000_000_000)
    }
    #expect(throws: StructuredHeadersError.self) {
      _ = try StructuredDecimal(scaledValue: -1_000_000_000_000_000)
    }
    #expect(throws: StructuredHeadersError.self) {
      _ = try StructuredDecimal(Double.nan)
    }
    #expect(throws: StructuredHeadersError.self) {
      _ = try StructuredDecimal(Double.infinity)
    }
    #expect(throws: StructuredHeadersError.self) {
      _ = try StructuredDecimal(1e15)
    }
    #expect(throws: StructuredHeadersError.self) {
      _ = try StructuredDecimal(Decimal.nan)
    }
  }

  @Test
  func `distinguishes strings from tokens`() throws {
    let dict = try StructuredHeaders.parseDictionary("a=\"hello\", b=hello")
    #expect(dict["a"]?.item?.value == .string("hello"))
    #expect(dict["a"]?.item?.stringValue == "hello")
    #expect(dict["a"]?.item?.tokenValue == nil)
    #expect(dict["b"]?.item?.value == .token("hello"))
    #expect(dict["b"]?.item?.tokenValue == "hello")
    #expect(dict["b"]?.item?.stringValue == nil)
  }

  @Test
  func `accepts unpadded base64 byte sequences per RFC 8941`() throws {
    let decoded = try StructuredHeaders.parseItem(":aGVsbG8:")
    #expect(decoded.bytesValue == Data("hello".utf8))
    #expect(try decoded.serialize() == ":aGVsbG8=:")
    #expect(try StructuredHeaders.parseItem(":YQ:").bytesValue == Data("a".utf8))
    #expect(try StructuredHeaders.parseItem(":YWI:").bytesValue == Data("ab".utf8))
  }

  @Test
  func `throws typed error on invalid base64 byte sequences`() {
    for invalid in [":a:", ":a=a=:", ":====:", ":========:", ":aGVsbG8==:", ":AA=A:", ":AAA==:", ":A===:", ":AA=:"] {
      #expect(throws: StructuredHeadersError.self) {
        _ = try StructuredHeaders.parseItem(invalid)
      }
    }
  }

  @Test
  func `serializes long byte sequences without line wrapping`() throws {
    let payload = Data(repeating: 0xAB, count: 120)
    let serialized = try StructuredItem.byteSequence(payload).serialize()
    #expect(!serialized.contains("\n"))
    #expect(!serialized.contains("\r"))
    let reparsed = try StructuredHeaders.parseItem(serialized)
    #expect(reparsed.bytesValue == payload)
  }

  @Test
  func `rejects non-ASCII combining characters in strings and keys`() {
    for invalid in ["b\u{0301}", " \u{0301}", "!\u{200D}", "hello\u{0010}", "hello\u{007F}"] {
      #expect(throws: StructuredHeadersError.self) {
        _ = try StructuredItem.string(invalid).serialize()
      }
      #expect(throws: StructuredHeadersError.self) {
        _ = try StructuredDictionary([(invalid, .string("ok"))]).serialize()
      }
    }
  }

  @Test
  func `validates dictionary keys and escapes strings`() throws {
    let dict = StructuredDictionary([
      ("hello", .string("world")),
      ("*hello", .string("world")),
      ("*_-.*", .string("")),
      ("test", .string("\\test\""))
    ])
    #expect(try dict.serialize() == "hello=\"world\", *hello=\"world\", *_-.*=\"\", test=\"\\\\test\\\"\"")

    for badKey in ["", "Hello", "hell&o", "1abc", "-abc"] {
      #expect(throws: StructuredHeadersError.self) {
        _ = try StructuredDictionary([(badKey, .string("world"))]).serialize()
      }
    }
  }

  @Test
  func `preserves dictionary and parameter insertion order with in-place overwrite`() throws {
    let dict = try StructuredHeaders.parseDictionary("a=1, b=2, a=3;x=1;y=2;x=9")
    #expect(dict.keys == ["a", "b"])
    #expect(dict["a"]?.item?.intValue == 3)
    #expect(dict["a"]?.parameters.keys == ["x", "y"])
    #expect(dict["a"]?.parameters["x"]?.intValue == 9)
    #expect(try dict.serialize() == "a=3;x=9;y=2, b=2")
  }

  @Test
  func `clears existing parameters when withParameters empty is called`() throws {
    let item = StructuredItem.string("a", parameters: StructuredParameters([("foo", .integer(1))]))
    let cleared = item.withParameters(.empty)
    #expect(cleared.parameters.isEmpty)
    #expect(try cleared.serialize() == "\"a\"")

    let inner = InnerList([item], parameters: StructuredParameters([("bar", .boolean(true))]))
    let clearedInner = inner.withParameters(.empty)
    #expect(clearedInner.parameters.isEmpty)
  }

  @Test
  func `rejects strings split across field lines and empty field lines`() {
    #expect(throws: StructuredHeadersError.self) {
      _ = try StructuredHeaders.parseList(fieldLines: ["\"hello", "world\""])
    }
    #expect(throws: StructuredHeadersError.self) {
      _ = try StructuredHeaders.parseDictionary(fieldLines: [])
    }
  }

  @Test
  func `serializes empty list and dictionary`() throws {
    #expect(try StructuredList().serialize().isEmpty)
    #expect(try StructuredDictionary().serialize().isEmpty)
    #expect(try StructuredList(["10", "20"]).serialize() == "\"10\", \"20\"")
  }

  @Test
  func `supports Swift literals and ordered mutation`() throws {
    var dict: StructuredDictionary = [
      "sig": true,
      "keyid": "root",
      "count": 42,
      "nested": [1, "two"]
    ]
    #expect(try dict.serialize() == "sig, keyid=\"root\", count=42, nested=(1 \"two\")")
    dict["keyid"] = "rotated"
    dict["count"] = nil
    #expect(dict.keys == ["sig", "keyid", "nested"])
    #expect(try dict.serialize() == "sig, keyid=\"rotated\", nested=(1 \"two\")")

    var params: StructuredParameters = ["a": 1, "b": true]
    params["a"] = "x"
    params["b"] = nil
    #expect(try StructuredItem.token("foo", parameters: params).serialize() == "foo;a=\"x\"")
  }
}
