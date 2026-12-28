// Copyright 2021-present 650 Industries. All rights reserved.

import Foundation

internal extension UInt8 {
  var isRFC8941Digit: Bool {
    (UInt8(ascii: "0")...UInt8(ascii: "9")).contains(self)
  }

  var isRFC8941LowercaseAlpha: Bool {
    (UInt8(ascii: "a")...UInt8(ascii: "z")).contains(self)
  }

  var isRFC8941Alpha: Bool {
    (UInt8(ascii: "A")...UInt8(ascii: "Z")).contains(self) || isRFC8941LowercaseAlpha
  }

  var isRFC8941KeyChar: Bool {
    isRFC8941LowercaseAlpha || isRFC8941Digit ||
      self == UInt8(ascii: "_") || self == UInt8(ascii: "-") ||
      self == UInt8(ascii: ".") || self == UInt8(ascii: "*")
  }

  var isRFC8941PrintableASCII: Bool {
    (0x20...0x7E).contains(self)
  }

  var isRFC8941TokenChar: Bool {
    guard (0x21...0x7E).contains(self) else {
      return false
    }
    switch self {
    case UInt8(ascii: "\""), UInt8(ascii: "("), UInt8(ascii: ")"), UInt8(ascii: ","),
      UInt8(ascii: ";"), UInt8(ascii: "<"), UInt8(ascii: "="), UInt8(ascii: ">"),
      UInt8(ascii: "?"), UInt8(ascii: "@"), UInt8(ascii: "["), UInt8(ascii: "\\"),
      UInt8(ascii: "]"), UInt8(ascii: "{"), UInt8(ascii: "}"):
      return false
    default:
      return true
    }
  }

  var isRFC8941Base64Char: Bool {
    isRFC8941Alpha || isRFC8941Digit ||
      self == UInt8(ascii: "+") || self == UInt8(ascii: "/") || self == UInt8(ascii: "=")
  }
}

internal enum RFC8941 {
  static let minInteger: Int64 = -999_999_999_999_999
  static let maxInteger: Int64 = 999_999_999_999_999

  static func validateKey(_ key: String) throws(StructuredHeadersError) {
    let bytes = key.utf8
    guard let first = bytes.first, first.isRFC8941LowercaseAlpha || first == UInt8(ascii: "*") else {
      throw .invalidKey(key)
    }
    for byte in bytes.dropFirst() where !byte.isRFC8941KeyChar {
      throw .invalidKey(key)
    }
  }

  static func validateString(_ value: String) throws(StructuredHeadersError) {
    for byte in value.utf8 where !byte.isRFC8941PrintableASCII {
      throw .invalidString(value)
    }
  }

  static func validateToken(_ value: String) throws(StructuredHeadersError) {
    let bytes = value.utf8
    guard let first = bytes.first, first.isRFC8941Alpha || first == UInt8(ascii: "*") else {
      throw .invalidToken(value)
    }
    for byte in bytes.dropFirst() where !byte.isRFC8941TokenChar {
      throw .invalidToken(value)
    }
  }

  static func validateInteger(_ value: Int64) throws(StructuredHeadersError) {
    guard (minInteger...maxInteger).contains(value) else {
      throw .numberOutOfRange(value)
    }
  }
}

public enum BareItem: Sendable, Hashable, ExpressibleByIntegerLiteral, ExpressibleByStringLiteral, ExpressibleByBooleanLiteral {
  case integer(Int64)
  case decimal(StructuredDecimal)
  case string(String)
  case token(String)
  case byteSequence(Data)
  case boolean(Bool)

  public init(integerLiteral value: Int64) {
    self = .integer(value)
  }

  public init(stringLiteral value: String) {
    self = .string(value)
  }

  public init(booleanLiteral value: Bool) {
    self = .boolean(value)
  }

  public var intValue: Int64? {
    if case let .integer(value) = self {
      return value
    }
    return nil
  }

  public var decimalValue: StructuredDecimal? {
    if case let .decimal(value) = self {
      return value
    }
    return nil
  }

  public var stringValue: String? {
    if case let .string(value) = self {
      return value
    }
    return nil
  }

  public var tokenValue: String? {
    if case let .token(value) = self {
      return value
    }
    return nil
  }

  public var bytesValue: Data? {
    if case let .byteSequence(value) = self {
      return value
    }
    return nil
  }

  public var boolValue: Bool? {
    if case let .boolean(value) = self {
      return value
    }
    return nil
  }

  public static func validatedInteger(_ value: Int64) throws(StructuredHeadersError) -> BareItem {
    try RFC8941.validateInteger(value)
    return .integer(value)
  }

  public static func validatedString(_ value: String) throws(StructuredHeadersError) -> BareItem {
    try RFC8941.validateString(value)
    return .string(value)
  }

  public static func validatedToken(_ value: String) throws(StructuredHeadersError) -> BareItem {
    try RFC8941.validateToken(value)
    return .token(value)
  }

  public func serialize() throws(StructuredHeadersError) -> String {
    var output = ""
    try StructuredHeadersSerializer.serialize(bareItem: self, into: &output)
    return output
  }
}

public struct StructuredParameters: Sendable, Hashable, RandomAccessCollection, ExpressibleByDictionaryLiteral {
  private struct Entry: Sendable, Hashable {
    let key: String
    var value: BareItem
  }

  public static let empty = StructuredParameters()

  private var entries: [Entry]

  public init(_ pairs: [(String, BareItem)] = []) {
    var result: [Entry] = []
    result.reserveCapacity(pairs.count)
    var indexByKey: [String: Int] = [:]
    indexByKey.reserveCapacity(pairs.count)
    for (key, value) in pairs {
      if let existingIndex = indexByKey[key] {
        result[existingIndex].value = value
      } else {
        indexByKey[key] = result.count
        result.append(Entry(key: key, value: value))
      }
    }
    self.entries = result
  }

  public init(dictionaryLiteral elements: (String, BareItem)...) {
    self.init(elements)
  }

  internal init(uncheckedPairs pairs: [(String, BareItem)]) {
    self.entries = pairs.map { Entry(key: $0.0, value: $0.1) }
  }

  public var startIndex: Int { entries.startIndex }
  public var endIndex: Int { entries.endIndex }

  public subscript(position: Int) -> (key: String, value: BareItem) {
    let entry = entries[position]
    return (entry.key, entry.value)
  }

  public subscript(key: String) -> BareItem? {
    get {
      entries.first { $0.key == key }?.value
    }
    set {
      if let existingIndex = entries.firstIndex(where: { $0.key == key }) {
        if let newValue {
          entries[existingIndex].value = newValue
        } else {
          entries.remove(at: existingIndex)
        }
      } else if let newValue {
        entries.append(Entry(key: key, value: newValue))
      }
    }
  }

  public var keys: [String] {
    entries.map(\.key)
  }

  public func serialize() throws(StructuredHeadersError) -> String {
    var output = ""
    try StructuredHeadersSerializer.serialize(parameters: self, into: &output)
    return output
  }
}

public struct StructuredItem: Sendable, Hashable, ExpressibleByIntegerLiteral, ExpressibleByStringLiteral, ExpressibleByBooleanLiteral {
  public let value: BareItem
  public let parameters: StructuredParameters

  public init(_ value: BareItem, parameters: StructuredParameters = .empty) {
    self.value = value
    self.parameters = parameters
  }

  public init(integerLiteral value: Int64) {
    self.init(.integer(value))
  }

  public init(stringLiteral value: String) {
    self.init(.string(value))
  }

  public init(booleanLiteral value: Bool) {
    self.init(.boolean(value))
  }

  public static func integer(_ value: Int64, parameters: StructuredParameters = .empty) -> StructuredItem {
    StructuredItem(.integer(value), parameters: parameters)
  }

  public static func decimal(_ value: StructuredDecimal, parameters: StructuredParameters = .empty) -> StructuredItem {
    StructuredItem(.decimal(value), parameters: parameters)
  }

  public static func string(_ value: String, parameters: StructuredParameters = .empty) -> StructuredItem {
    StructuredItem(.string(value), parameters: parameters)
  }

  public static func token(_ value: String, parameters: StructuredParameters = .empty) -> StructuredItem {
    StructuredItem(.token(value), parameters: parameters)
  }

  public static func byteSequence(_ value: Data, parameters: StructuredParameters = .empty) -> StructuredItem {
    StructuredItem(.byteSequence(value), parameters: parameters)
  }

  public static func boolean(_ value: Bool, parameters: StructuredParameters = .empty) -> StructuredItem {
    StructuredItem(.boolean(value), parameters: parameters)
  }

  public var intValue: Int64? { value.intValue }
  public var decimalValue: StructuredDecimal? { value.decimalValue }
  public var stringValue: String? { value.stringValue }
  public var tokenValue: String? { value.tokenValue }
  public var bytesValue: Data? { value.bytesValue }
  public var boolValue: Bool? { value.boolValue }

  public func withParameters(_ parameters: StructuredParameters) -> StructuredItem {
    StructuredItem(value, parameters: parameters)
  }

  public func serialize() throws(StructuredHeadersError) -> String {
    try StructuredHeaders.serialize(self)
  }
}

public struct InnerList: Sendable, Hashable, ExpressibleByArrayLiteral {
  public let items: [StructuredItem]
  public let parameters: StructuredParameters

  public init(_ items: [StructuredItem] = [], parameters: StructuredParameters = .empty) {
    self.items = items
    self.parameters = parameters
  }

  public init(arrayLiteral elements: StructuredItem...) {
    self.init(elements)
  }

  public func withParameters(_ parameters: StructuredParameters) -> InnerList {
    InnerList(items, parameters: parameters)
  }

  public func serialize() throws(StructuredHeadersError) -> String {
    var output = ""
    try StructuredHeadersSerializer.serialize(innerList: self, into: &output)
    return output
  }
}

public enum ListMember: Sendable, Hashable, ExpressibleByIntegerLiteral, ExpressibleByStringLiteral, ExpressibleByBooleanLiteral, ExpressibleByArrayLiteral {
  case item(StructuredItem)
  case innerList(InnerList)

  public init(integerLiteral value: Int64) {
    self = .item(.integer(value))
  }

  public init(stringLiteral value: String) {
    self = .item(.string(value))
  }

  public init(booleanLiteral value: Bool) {
    self = .item(.boolean(value))
  }

  public init(arrayLiteral elements: StructuredItem...) {
    self = .innerList(InnerList(elements))
  }

  public var item: StructuredItem? {
    if case let .item(value) = self {
      return value
    }
    return nil
  }

  public var innerList: InnerList? {
    if case let .innerList(value) = self {
      return value
    }
    return nil
  }

  public var parameters: StructuredParameters {
    switch self {
    case let .item(item):
      return item.parameters
    case let .innerList(innerList):
      return innerList.parameters
    }
  }

  public static func integer(_ value: Int64, parameters: StructuredParameters = .empty) -> ListMember {
    .item(.integer(value, parameters: parameters))
  }

  public static func decimal(_ value: StructuredDecimal, parameters: StructuredParameters = .empty) -> ListMember {
    .item(.decimal(value, parameters: parameters))
  }

  public static func string(_ value: String, parameters: StructuredParameters = .empty) -> ListMember {
    .item(.string(value, parameters: parameters))
  }

  public static func token(_ value: String, parameters: StructuredParameters = .empty) -> ListMember {
    .item(.token(value, parameters: parameters))
  }

  public static func byteSequence(_ value: Data, parameters: StructuredParameters = .empty) -> ListMember {
    .item(.byteSequence(value, parameters: parameters))
  }

  public static func boolean(_ value: Bool, parameters: StructuredParameters = .empty) -> ListMember {
    .item(.boolean(value, parameters: parameters))
  }
}

public struct StructuredList: Sendable, Hashable, RandomAccessCollection, ExpressibleByArrayLiteral {
  public let members: [ListMember]

  public init(_ members: [ListMember] = []) {
    self.members = members
  }

  public init(arrayLiteral elements: ListMember...) {
    self.members = elements
  }

  public var startIndex: Int { members.startIndex }
  public var endIndex: Int { members.endIndex }

  public subscript(position: Int) -> ListMember {
    members[position]
  }

  public func serialize() throws(StructuredHeadersError) -> String {
    try StructuredHeaders.serialize(self)
  }
}

public struct StructuredDictionary: Sendable, Hashable, RandomAccessCollection, ExpressibleByDictionaryLiteral {
  private struct Entry: Sendable, Hashable {
    let key: String
    var value: ListMember
  }

  private var entries: [Entry]

  public init(_ pairs: [(String, ListMember)] = []) {
    var result: [Entry] = []
    result.reserveCapacity(pairs.count)
    var indexByKey: [String: Int] = [:]
    indexByKey.reserveCapacity(pairs.count)
    for (key, value) in pairs {
      if let existingIndex = indexByKey[key] {
        result[existingIndex].value = value
      } else {
        indexByKey[key] = result.count
        result.append(Entry(key: key, value: value))
      }
    }
    self.entries = result
  }

  public init(dictionaryLiteral elements: (String, ListMember)...) {
    self.init(elements)
  }

  internal init(uncheckedPairs pairs: [(String, ListMember)]) {
    self.entries = pairs.map { Entry(key: $0.0, value: $0.1) }
  }

  public var startIndex: Int { entries.startIndex }
  public var endIndex: Int { entries.endIndex }

  public subscript(position: Int) -> (key: String, value: ListMember) {
    let entry = entries[position]
    return (entry.key, entry.value)
  }

  public subscript(key: String) -> ListMember? {
    get {
      entries.first { $0.key == key }?.value
    }
    set {
      if let existingIndex = entries.firstIndex(where: { $0.key == key }) {
        if let newValue {
          entries[existingIndex].value = newValue
        } else {
          entries.remove(at: existingIndex)
        }
      } else if let newValue {
        entries.append(Entry(key: key, value: newValue))
      }
    }
  }

  public var keys: [String] {
    entries.map(\.key)
  }

  public func serialize() throws(StructuredHeadersError) -> String {
    try StructuredHeaders.serialize(self)
  }
}
