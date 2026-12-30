// Copyright 2021-present 650 Industries. All rights reserved.

import Foundation

public enum StructuredHeaders {
  public static func parseItem(_ raw: String) throws(StructuredHeadersError) -> StructuredItem {
    try StructuredHeadersParser.parse(raw: raw) { parser throws(StructuredHeadersError) in
      try parser.parseItem()
    }
  }

  public static func parseItem(fieldLines: [String]) throws(StructuredHeadersError) -> StructuredItem {
    try StructuredHeadersParser.parse(fieldLines: fieldLines) { parser throws(StructuredHeadersError) in
      try parser.parseItem()
    }
  }

  public static func parseList(_ raw: String) throws(StructuredHeadersError) -> StructuredList {
    try StructuredHeadersParser.parse(raw: raw) { parser throws(StructuredHeadersError) in
      try parser.parseList()
    }
  }

  public static func parseList(fieldLines: [String]) throws(StructuredHeadersError) -> StructuredList {
    try StructuredHeadersParser.parse(fieldLines: fieldLines) { parser throws(StructuredHeadersError) in
      try parser.parseList()
    }
  }

  public static func parseDictionary(_ raw: String) throws(StructuredHeadersError) -> StructuredDictionary {
    try StructuredHeadersParser.parse(raw: raw) { parser throws(StructuredHeadersError) in
      try parser.parseDictionary()
    }
  }

  public static func parseDictionary(fieldLines: [String]) throws(StructuredHeadersError) -> StructuredDictionary {
    try StructuredHeadersParser.parse(fieldLines: fieldLines) { parser throws(StructuredHeadersError) in
      try parser.parseDictionary()
    }
  }

  public static func serialize(_ item: StructuredItem) throws(StructuredHeadersError) -> String {
    var output = ""
    try StructuredHeadersSerializer.serialize(item: item, into: &output)
    return output
  }

  public static func serialize(_ list: StructuredList) throws(StructuredHeadersError) -> String {
    var output = ""
    try StructuredHeadersSerializer.serialize(list: list, into: &output)
    return output
  }

  public static func serialize(_ dictionary: StructuredDictionary) throws(StructuredHeadersError) -> String {
    var output = ""
    try StructuredHeadersSerializer.serialize(dictionary: dictionary, into: &output)
    return output
  }
}
