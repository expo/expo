// Copyright 2021-present 650 Industries. All rights reserved.

import Foundation

internal struct StructuredHeadersParser {
  private let bytes: UnsafeBufferPointer<UInt8>
  private let lineBoundaries: Set<Int>
  private var position: Int = 0

  static func parse<T>(
    raw: String,
    _ body: (inout StructuredHeadersParser) throws(StructuredHeadersError) -> T
  ) throws(StructuredHeadersError) -> T {
    if let outcome = raw.utf8.withContiguousStorageIfAvailable({ buffer in
      run(bytes: buffer, lineBoundaries: [], body)
    }) {
      return try outcome.get()
    }
    let copied = Array(raw.utf8)
    let outcome = copied.withUnsafeBufferPointer { buffer in
      run(bytes: buffer, lineBoundaries: [], body)
    }
    return try outcome.get()
  }

  static func parse<T>(
    fieldLines: [String],
    _ body: (inout StructuredHeadersParser) throws(StructuredHeadersError) -> T
  ) throws(StructuredHeadersError) -> T {
    guard !fieldLines.isEmpty else {
      throw .parseError(message: "Empty field lines", position: 0)
    }
    if fieldLines.count == 1 {
      return try parse(raw: fieldLines[0], body)
    }

    var joined: [UInt8] = []
    var boundaries: Set<Int> = []
    for (lineIndex, line) in fieldLines.enumerated() {
      if lineIndex > 0 {
        boundaries.insert(joined.count)
        joined.append(UInt8(ascii: ","))
      }
      for byte in line.utf8 {
        if byte > 0x7F {
          throw .invalidCharacter(position: joined.count, byte: byte)
        }
        joined.append(byte)
      }
    }
    let outcome: Result<T, StructuredHeadersError> = joined.withUnsafeBufferPointer { buffer in
      do throws(StructuredHeadersError) {
        var parser = StructuredHeadersParser(validatedBytes: buffer, lineBoundaries: boundaries)
        return .success(try body(&parser))
      } catch {
        return .failure(error)
      }
    }
    return try outcome.get()
  }

  private static func run<T>(
    bytes: UnsafeBufferPointer<UInt8>,
    lineBoundaries: Set<Int>,
    _ body: (inout StructuredHeadersParser) throws(StructuredHeadersError) -> T
  ) -> Result<T, StructuredHeadersError> {
    do throws(StructuredHeadersError) {
      var parser = try StructuredHeadersParser(bytes: bytes, lineBoundaries: lineBoundaries)
      return .success(try body(&parser))
    } catch {
      return .failure(error)
    }
  }

  private init(bytes: UnsafeBufferPointer<UInt8>, lineBoundaries: Set<Int>) throws(StructuredHeadersError) {
    for index in bytes.indices where bytes[index] > 0x7F {
      throw .invalidCharacter(position: index, byte: bytes[index])
    }
    self.bytes = bytes
    self.lineBoundaries = lineBoundaries
  }

  private init(validatedBytes: UnsafeBufferPointer<UInt8>, lineBoundaries: Set<Int>) {
    self.bytes = validatedBytes
    self.lineBoundaries = lineBoundaries
  }

  mutating func parseItem() throws(StructuredHeadersError) -> StructuredItem {
    skipSpaces()
    let item = try parseItemInternal()
    skipSpaces()
    try ensureEnd()
    return item
  }

  mutating func parseList() throws(StructuredHeadersError) -> StructuredList {
    skipSpaces()
    let list = try parseListInternal()
    skipSpaces()
    try ensureEnd()
    return list
  }

  mutating func parseDictionary() throws(StructuredHeadersError) -> StructuredDictionary {
    skipSpaces()
    let dictionary = try parseDictionaryInternal()
    skipSpaces()
    try ensureEnd()
    return dictionary
  }

  private mutating func ensureEnd() throws(StructuredHeadersError) {
    if hasRemaining {
      throw .parseError(message: "Unexpected trailing characters", position: position)
    }
  }

  private mutating func parseListInternal() throws(StructuredHeadersError) -> StructuredList {
    var members: [ListMember] = []
    while hasRemaining {
      members.append(try parseItemOrInnerList())
      skipOWS()
      if !hasRemaining {
        return StructuredList(members)
      }
      guard consume() == UInt8(ascii: ",") else {
        throw .parseError(message: "Expected ',' in list", position: position - 1)
      }
      skipOWS()
      if !hasRemaining {
        throw .parseError(message: "List cannot have a trailing comma", position: position)
      }
    }
    return StructuredList(members)
  }

  private mutating func parseItemOrInnerList() throws(StructuredHeadersError) -> ListMember {
    if peek() == UInt8(ascii: "(") {
      return .innerList(try parseInnerList())
    }
    return .item(try parseItemInternal())
  }

  private mutating func parseInnerList() throws(StructuredHeadersError) -> InnerList {
    guard consume() == UInt8(ascii: "(") else {
      throw .parseError(message: "Inner list must start with '('", position: position)
    }
    var items: [StructuredItem] = []
    while hasRemaining {
      skipSpaces()
      if peek() == UInt8(ascii: ")") {
        position += 1
        let parameters = try parseParameters()
        return InnerList(items, parameters: parameters)
      }
      items.append(try parseItemInternal())
      guard let next = peek(), next == UInt8(ascii: " ") || next == UInt8(ascii: ")") else {
        throw .parseError(message: "Expected SP or ')' after inner list item", position: position)
      }
    }
    throw .parseError(message: "Inner list must end with ')'", position: position)
  }

  private mutating func parseDictionaryInternal() throws(StructuredHeadersError) -> StructuredDictionary {
    var pairs: [(String, ListMember)] = []
    var indexByKey: [String: Int] = [:]
    while hasRemaining {
      let key = try parseKey()
      let member: ListMember
      if peek() == UInt8(ascii: "=") {
        position += 1
        member = try parseItemOrInnerList()
      } else {
        let parameters = try parseParameters()
        member = .item(StructuredItem(.boolean(true), parameters: parameters))
      }
      if let existingIndex = indexByKey[key] {
        pairs[existingIndex].1 = member
      } else {
        indexByKey[key] = pairs.count
        pairs.append((key, member))
      }
      skipOWS()
      if !hasRemaining {
        return StructuredDictionary(uncheckedPairs: pairs)
      }
      guard consume() == UInt8(ascii: ",") else {
        throw .parseError(message: "Expected ',' in dictionary", position: position - 1)
      }
      skipOWS()
      if !hasRemaining {
        throw .parseError(message: "Dictionary cannot have a trailing comma", position: position)
      }
    }
    return StructuredDictionary(uncheckedPairs: pairs)
  }

  private mutating func parseItemInternal() throws(StructuredHeadersError) -> StructuredItem {
    let bareItem = try parseBareItem()
    let parameters = try parseParameters()
    return StructuredItem(bareItem, parameters: parameters)
  }

  private mutating func parseBareItem() throws(StructuredHeadersError) -> BareItem {
    guard let first = peek() else {
      throw .parseError(message: "Expected bare item", position: position)
    }
    if first.isRFC8941Digit || first == UInt8(ascii: "-") {
      return try parseNumber()
    }
    if first == UInt8(ascii: "\"") {
      return .string(try parseString())
    }
    if first.isRFC8941Alpha || first == UInt8(ascii: "*") {
      return .token(try parseToken())
    }
    if first == UInt8(ascii: ":") {
      return .byteSequence(try parseByteSequence())
    }
    if first == UInt8(ascii: "?") {
      return .boolean(try parseBoolean())
    }
    throw .parseError(message: "Unrecognized bare item start", position: position)
  }

  private mutating func parseParameters() throws(StructuredHeadersError) -> StructuredParameters {
    var pairs: [(String, BareItem)] = []
    var indexByKey: [String: Int] = [:]
    while peek() == UInt8(ascii: ";") {
      position += 1
      skipSpaces()
      let key = try parseKey()
      let value: BareItem
      if peek() == UInt8(ascii: "=") {
        position += 1
        value = try parseBareItem()
      } else {
        value = .boolean(true)
      }
      if let existingIndex = indexByKey[key] {
        pairs[existingIndex].1 = value
      } else {
        indexByKey[key] = pairs.count
        pairs.append((key, value))
      }
    }
    return StructuredParameters(uncheckedPairs: pairs)
  }

  private mutating func parseKey() throws(StructuredHeadersError) -> String {
    guard let first = peek(), first.isRFC8941LowercaseAlpha || first == UInt8(ascii: "*") else {
      throw .parseError(message: "Key must begin with a lowercase letter or '*'", position: position)
    }
    let start = position
    position += 1
    while let next = peek(), next.isRFC8941KeyChar {
      position += 1
    }
    return decodeASCII(bytes[start..<position])
  }

  private mutating func parseNumber() throws(StructuredHeadersError) -> BareItem {
    var sign: Int64 = 1
    if peek() == UInt8(ascii: "-") {
      sign = -1
      position += 1
    }
    guard let first = peek(), first.isRFC8941Digit else {
      throw .parseError(message: "Number must begin with a digit", position: position)
    }

    var isDecimal = false
    var integerDigits = 0
    var fractionalDigits = 0
    var integerPart: Int64 = 0
    var fractionalPart: Int64 = 0

    while let next = peek() {
      if next.isRFC8941Digit {
        let digit = Int64(next - UInt8(ascii: "0"))
        if !isDecimal {
          integerDigits += 1
          if integerDigits > 15 {
            throw .parseError(message: "Integer cannot have more than 15 digits", position: position)
          }
          integerPart = integerPart * 10 + digit
        } else {
          fractionalDigits += 1
          if fractionalDigits > 3 {
            throw .parseError(message: "Decimal cannot have more than 3 fractional digits", position: position)
          }
          if integerDigits + 1 + fractionalDigits > 16 {
            throw .parseError(message: "Decimal cannot have more than 16 characters", position: position)
          }
          fractionalPart = fractionalPart * 10 + digit
        }
        position += 1
      } else if !isDecimal && next == UInt8(ascii: ".") {
        if integerDigits > 12 {
          throw .parseError(message: "Decimal cannot have more than 12 integer digits", position: position)
        }
        isDecimal = true
        position += 1
      } else {
        break
      }
    }

    if !isDecimal {
      return .integer(integerPart * sign)
    }

    guard fractionalDigits >= 1 else {
      throw .parseError(message: "Decimal cannot end with '.'", position: position)
    }

    let scaleMultiplier: Int64 = switch fractionalDigits {
    case 1: 100
    case 2: 10
    default: 1
    }
    let scaled = (integerPart * 1000 + fractionalPart * scaleMultiplier) * sign
    return .decimal(StructuredDecimal(uncheckedScaledValue: scaled))
  }

  private mutating func parseString() throws(StructuredHeadersError) -> String {
    guard consume() == UInt8(ascii: "\"") else {
      throw .parseError(message: "String must begin with '\"'", position: position)
    }
    var output: [UInt8] = []
    while hasRemaining {
      if !lineBoundaries.isEmpty && lineBoundaries.contains(position) {
        throw .parseError(message: "String crosses field line boundary", position: position)
      }
      let next = consume()
      if next == UInt8(ascii: "\\") {
        guard hasRemaining else {
          throw .parseError(message: "String cannot end with '\\'", position: position)
        }
        let escaped = consume()
        guard escaped == UInt8(ascii: "\"") || escaped == UInt8(ascii: "\\") else {
          throw .parseError(message: "Invalid escape sequence in string", position: position - 1)
        }
        output.append(escaped)
      } else if next == UInt8(ascii: "\"") {
        return decodeASCII(output)
      } else if !next.isRFC8941PrintableASCII {
        throw .parseError(message: "Invalid character in string", position: position - 1)
      } else {
        output.append(next)
      }
    }
    throw .parseError(message: "String must have a closing '\"'", position: position)
  }

  private mutating func parseToken() throws(StructuredHeadersError) -> String {
    guard let first = peek(), first.isRFC8941Alpha || first == UInt8(ascii: "*") else {
      throw .parseError(message: "Token must begin with an alphabetic character or '*'", position: position)
    }
    let start = position
    position += 1
    while let next = peek(), next.isRFC8941TokenChar {
      position += 1
    }
    return decodeASCII(bytes[start..<position])
  }

  private mutating func parseByteSequence() throws(StructuredHeadersError) -> Data {
    let startPosition = position
    guard consume() == UInt8(ascii: ":") else {
      throw .parseError(message: "Byte sequence must begin with ':'", position: startPosition)
    }
    let contentStart = position
    var paddingCount = 0
    while hasRemaining {
      let next = consume()
      if next == UInt8(ascii: ":") {
        let contentEnd = position - 1
        let length = contentEnd - contentStart
        var base64String = decodeASCII(bytes[contentStart..<contentEnd])
        if paddingCount > 0 {
          guard length.isMultiple(of: 4), paddingCount <= 2 else {
            throw .invalidBase64(position: contentStart)
          }
        } else {
          switch length % 4 {
          case 0:
            break
          case 2:
            base64String += "=="
          case 3:
            base64String += "="
          default:
            throw .invalidBase64(position: contentStart)
          }
        }
        guard let decoded = Data(base64Encoded: base64String) else {
          throw .invalidBase64(position: contentStart)
        }
        return decoded
      }
      guard next.isRFC8941Base64Char else {
        throw .parseError(message: "Byte sequence can only contain valid base64 characters", position: position - 1)
      }
      if next == UInt8(ascii: "=") {
        paddingCount += 1
      } else if paddingCount > 0 {
        throw .invalidBase64(position: position - 1)
      }
    }
    throw .parseError(message: "Byte sequence must have a closing ':'", position: position)
  }

  private mutating func parseBoolean() throws(StructuredHeadersError) -> Bool {
    guard consume() == UInt8(ascii: "?") else {
      throw .parseError(message: "Boolean must begin with '?'", position: position)
    }
    switch peek() {
    case UInt8(ascii: "1"):
      position += 1
      return true
    case UInt8(ascii: "0"):
      position += 1
      return false
    case nil:
      throw .parseError(message: "Incomplete boolean value", position: position)
    default:
      throw .parseError(message: "Invalid boolean value", position: position)
    }
  }

  private var hasRemaining: Bool {
    position < bytes.count
  }

  private func peek() -> UInt8? {
    hasRemaining ? bytes[position] : nil
  }

  @discardableResult
  private mutating func consume() -> UInt8 {
    let byte = bytes[position]
    position += 1
    return byte
  }

  private mutating func skipSpaces() {
    while peek() == UInt8(ascii: " ") {
      position += 1
    }
  }

  private mutating func skipOWS() {
    while let byte = peek(), byte == UInt8(ascii: " ") || byte == UInt8(ascii: "\t") {
      position += 1
    }
  }

  private func decodeASCII<S: Sequence>(_ slice: S) -> String where S.Element == UInt8 {
    String(bytes: slice, encoding: .ascii) ?? ""
  }
}
