// Copyright 2021-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoStructuredHeaders

private final class BundleToken {}

@Suite("RFC 8941 specification fixtures")
struct StructuredHeadersSpecTests {
  private static let fixtureNames = [
    "binary",
    "boolean",
    "dictionary",
    "examples",
    "item",
    "key-generated",
    "large-generated",
    "list",
    "listlist",
    "number",
    "number-generated",
    "param-dict",
    "param-list",
    "param-listlist",
    "string",
    "string-generated",
    "token",
    "token-generated"
  ]

  @Test(arguments: fixtureNames)
  func `passes specification fixture`(fixtureName: String) throws {
    let tests = try loadFixtures(named: fixtureName)
    #expect(!tests.isEmpty)

    for testCase in tests {
      let name = (testCase["name"] as? String) ?? "<unnamed>"
      guard let raw = testCase["raw"] as? [String],
        let headerType = testCase["header_type"] as? String else {
        Issue.record("Malformed fixture entry in \(fixtureName): \(name)")
        continue
      }

      let mustFail = (testCase["must_fail"] as? Bool) ?? false
      let canFail = (testCase["can_fail"] as? Bool) ?? false

      if mustFail {
        #expect(throws: StructuredHeadersError.self, "Expected failure for [\(fixtureName)] \(name)") {
          _ = try parse(fieldLines: raw, headerType: headerType)
        }
        continue
      }

      let parsed: ParsedField
      do {
        parsed = try parse(fieldLines: raw, headerType: headerType)
      } catch {
        if canFail {
          continue
        }
        Issue.record("Unexpected parse failure for [\(fixtureName)] \(name): \(error)")
        continue
      }

      guard let expected = testCase["expected"] else {
        Issue.record("Missing expected value for [\(fixtureName)] \(name)")
        continue
      }

      assertMatches(parsed: parsed, expected: expected, context: "[\(fixtureName)] \(name)")

      let serialized = try parsed.serialize()
      if let canonical = testCase["canonical"] as? [String] {
        let expectedCanonical = canonical.joined(separator: ", ")
        #expect(serialized == expectedCanonical, "Canonical mismatch for [\(fixtureName)] \(name)")
      } else {
        let expectedCanonical = raw.joined(separator: ", ")
        #expect(serialized == expectedCanonical, "Round-trip mismatch for [\(fixtureName)] \(name)")
      }
    }
  }

  private enum ParsedField {
    case item(StructuredItem)
    case list(StructuredList)
    case dictionary(StructuredDictionary)

    func serialize() throws -> String {
      switch self {
      case let .item(item):
        return try StructuredHeaders.serialize(item)
      case let .list(list):
        return try StructuredHeaders.serialize(list)
      case let .dictionary(dictionary):
        return try StructuredHeaders.serialize(dictionary)
      }
    }
  }

  private func parse(fieldLines: [String], headerType: String) throws -> ParsedField {
    switch headerType {
    case "item":
      return .item(try StructuredHeaders.parseItem(fieldLines: fieldLines))
    case "list":
      return .list(try StructuredHeaders.parseList(fieldLines: fieldLines))
    case "dictionary":
      return .dictionary(try StructuredHeaders.parseDictionary(fieldLines: fieldLines))
    default:
      throw StructuredHeadersError.parseError(message: "Unknown header_type \(headerType)", position: 0)
    }
  }

  private func loadFixtures(named name: String) throws -> [[String: Any]] {
    let bundle = Bundle(for: BundleToken.self)
    let url = bundle.url(forResource: name, withExtension: "json")
      ?? bundle.url(forResource: name, withExtension: "json", subdirectory: "TestFixtures")
    guard let fixtureURL = url else {
      throw StructuredHeadersError.parseError(message: "Missing fixture \(name).json", position: 0)
    }
    let data = try Data(contentsOf: fixtureURL)
    guard let json = try JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
      throw StructuredHeadersError.parseError(message: "Invalid JSON in \(name).json", position: 0)
    }
    return json
  }

  private func assertMatches(parsed: ParsedField, expected: Any, context: String) {
    switch parsed {
    case let .item(item):
      assertItem(item, matches: expected, context: context)
    case let .list(list):
      guard let expectedMembers = expected as? [Any] else {
        Issue.record("Expected array for list in \(context)")
        return
      }
      #expect(list.count == expectedMembers.count, "List count mismatch in \(context)")
      for (member, expectedMember) in zip(list, expectedMembers) {
        assertMember(member, matches: expectedMember, context: context)
      }
    case let .dictionary(dictionary):
      guard let expectedEntries = expected as? [[Any]] else {
        Issue.record("Expected array of pairs for dictionary in \(context)")
        return
      }
      #expect(dictionary.count == expectedEntries.count, "Dictionary count mismatch in \(context)")
      for ((key, value), expectedPair) in zip(dictionary, expectedEntries) {
        #expect(expectedPair.count == 2, "Expected key/value pair in \(context)")
        let expectedKey = expectedPair[0] as? String
        #expect(key == expectedKey, "Dictionary key mismatch in \(context)")
        assertMember(value, matches: expectedPair[1], context: context)
      }
    }
  }

  private func assertMember(_ member: ListMember, matches expected: Any, context: String) {
    switch member {
    case let .item(item):
      assertItem(item, matches: expected, context: context)
    case let .innerList(innerList):
      guard let tuple = expected as? [Any], tuple.count == 2,
        let expectedItems = tuple[0] as? [Any] else {
        Issue.record("Expected [items, params] for inner list in \(context)")
        return
      }
      #expect(innerList.items.count == expectedItems.count, "Inner list count mismatch in \(context)")
      for (item, expectedItem) in zip(innerList.items, expectedItems) {
        assertItem(item, matches: expectedItem, context: context)
      }
      assertParameters(innerList.parameters, matches: tuple[1], context: context)
    }
  }

  private func assertItem(_ item: StructuredItem, matches expected: Any, context: String) {
    guard let tuple = expected as? [Any], tuple.count == 2 else {
      Issue.record("Expected [bareItem, params] in \(context)")
      return
    }
    assertBareItem(item.value, matches: tuple[0], context: context)
    assertParameters(item.parameters, matches: tuple[1], context: context)
  }

  private func assertParameters(_ parameters: StructuredParameters, matches expected: Any, context: String) {
    guard let expectedPairs = expected as? [[Any]] else {
      Issue.record("Expected array of parameter pairs in \(context)")
      return
    }
    #expect(parameters.count == expectedPairs.count, "Parameter count mismatch in \(context)")
    for ((key, value), expectedPair) in zip(parameters, expectedPairs) {
      #expect(expectedPair.count == 2, "Expected parameter [key, value] in \(context)")
      #expect(key == (expectedPair[0] as? String), "Parameter key mismatch in \(context)")
      assertBareItem(value, matches: expectedPair[1], context: context)
    }
  }

  private func assertBareItem(_ bareItem: BareItem, matches expected: Any, context: String) {
    if let typed = expected as? [String: String], let typeTag = typed["__type"], let rawValue = typed["value"] {
      switch typeTag {
      case "token":
        #expect(bareItem == .token(rawValue), "Token mismatch in \(context)")
      case "binary":
        let expectedData = decodeBase32(rawValue)
        #expect(bareItem == .byteSequence(expectedData), "Binary mismatch in \(context)")
      default:
        Issue.record("Unsupported fixture __type '\(typeTag)' in \(context)")
      }
      return
    }

    if let expectedString = expected as? String {
      #expect(bareItem == .string(expectedString), "String mismatch in \(context)")
      return
    }

    // swiftlint:disable:next legacy_objc_type
    if let number = expected as? NSNumber {
      if CFGetTypeID(number) == CFBooleanGetTypeID() {
        #expect(bareItem == .boolean(number.boolValue), "Boolean mismatch in \(context)")
        return
      }
      switch bareItem {
      case let .integer(value):
        #expect(value == number.int64Value, "Integer mismatch in \(context)")
      case let .decimal(decimal):
        #expect(abs(decimal.doubleValue - number.doubleValue) < 1e-9, "Decimal mismatch in \(context)")
      default:
        Issue.record("Expected number, got \(bareItem) in \(context)")
      }
      return
    }

    Issue.record("Unexpected expected fixture value \(expected) in \(context)")
  }

  private func decodeBase32(_ encoded: String) -> Data {
    var result: [UInt8] = []
    var buffer: UInt32 = 0
    var bitsLeft = 0

    for byte in encoded.utf8 {
      if byte == 0x3D {
        break
      }
      let value: UInt32
      switch byte {
      case 0x41...0x5A:
        value = UInt32(byte - 0x41)
      case 0x61...0x7A:
        value = UInt32(byte - 0x61)
      case 0x32...0x37:
        value = UInt32(byte - 0x32 + 26)
      default:
        continue
      }
      buffer = (buffer << 5) | value
      bitsLeft += 5
      if bitsLeft >= 8 {
        bitsLeft -= 8
        result.append(UInt8((buffer >> bitsLeft) & 0xFF))
      }
    }
    return Data(result)
  }
}
