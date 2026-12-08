// Copyright 2021-present 650 Industries. All rights reserved.

import Foundation

internal enum StructuredHeadersSerializer {
  static func serialize(item: StructuredItem, into output: inout String) throws(StructuredHeadersError) {
    try serialize(bareItem: item.value, into: &output)
    try serialize(parameters: item.parameters, into: &output)
  }

  static func serialize(list: StructuredList, into output: inout String) throws(StructuredHeadersError) {
    for (index, member) in list.members.enumerated() {
      if index > 0 {
        output.append(", ")
      }
      try serialize(member: member, into: &output)
    }
  }

  static func serialize(dictionary: StructuredDictionary, into output: inout String) throws(StructuredHeadersError) {
    for (index, (key, member)) in dictionary.enumerated() {
      if index > 0 {
        output.append(", ")
      }
      try RFC8941.validateKey(key)
      output.append(key)
      if case let .item(item) = member, item.value == .boolean(true) {
        try serialize(parameters: item.parameters, into: &output)
      } else {
        output.append("=")
        try serialize(member: member, into: &output)
      }
    }
  }

  static func serialize(innerList: InnerList, into output: inout String) throws(StructuredHeadersError) {
    output.append("(")
    for (index, item) in innerList.items.enumerated() {
      if index > 0 {
        output.append(" ")
      }
      try serialize(item: item, into: &output)
    }
    output.append(")")
    try serialize(parameters: innerList.parameters, into: &output)
  }

  static func serialize(parameters: StructuredParameters, into output: inout String) throws(StructuredHeadersError) {
    for (key, value) in parameters {
      try RFC8941.validateKey(key)
      output.append(";")
      output.append(key)
      if value != .boolean(true) {
        output.append("=")
        try serialize(bareItem: value, into: &output)
      }
    }
  }

  static func serialize(bareItem: BareItem, into output: inout String) throws(StructuredHeadersError) {
    switch bareItem {
    case let .integer(value):
      try RFC8941.validateInteger(value)
      output.append(String(value))
    case let .decimal(decimal):
      decimal.serialize(into: &output)
    case let .string(value):
      try RFC8941.validateString(value)
      output.append("\"")
      let utf8 = value.utf8
      var chunkStart = utf8.startIndex
      var cursor = chunkStart
      while cursor < utf8.endIndex {
        let byte = utf8[cursor]
        if byte == UInt8(ascii: "\\") || byte == UInt8(ascii: "\"") {
          if chunkStart < cursor {
            output.append(contentsOf: value[chunkStart..<cursor])
          }
          output.append("\\")
          output.append(Character(UnicodeScalar(byte)))
          cursor = utf8.index(after: cursor)
          chunkStart = cursor
        } else {
          cursor = utf8.index(after: cursor)
        }
      }
      if chunkStart < utf8.endIndex {
        output.append(contentsOf: value[chunkStart..<utf8.endIndex])
      }
      output.append("\"")
    case let .token(value):
      try RFC8941.validateToken(value)
      output.append(value)
    case let .byteSequence(data):
      output.append(":")
      output.append(data.base64EncodedString())
      output.append(":")
    case let .boolean(value):
      output.append(value ? "?1" : "?0")
    }
  }

  private static func serialize(member: ListMember, into output: inout String) throws(StructuredHeadersError) {
    switch member {
    case let .item(item):
      try serialize(item: item, into: &output)
    case let .innerList(innerList):
      try serialize(innerList: innerList, into: &output)
    }
  }
}
