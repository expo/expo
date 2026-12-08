// Copyright 2021-present 650 Industries. All rights reserved.

import Foundation

public enum StructuredHeadersError: Error, Sendable, Equatable, LocalizedError {
  case invalidCharacter(position: Int, byte: UInt8)
  case parseError(message: String, position: Int)
  case invalidKey(String)
  case invalidString(String)
  case invalidToken(String)
  case numberOutOfRange(Int64)
  case invalidDecimal(String)
  case invalidBase64(position: Int)

  public var errorDescription: String? {
    switch self {
    case let .invalidCharacter(position, byte):
      return "Invalid character 0x\(String(byte, radix: 16)) at position \(position)"
    case let .parseError(message, position):
      return "\(message) at position \(position)"
    case let .invalidKey(key):
      return "Invalid structured header key: '\(key)'"
    case let .invalidString(value):
      return "Invalid structured header string: '\(value)'"
    case let .invalidToken(value):
      return "Invalid structured header token: '\(value)'"
    case let .numberOutOfRange(value):
      return "Structured header number out of range: \(value)"
    case let .invalidDecimal(value):
      return "Invalid structured header decimal: \(value)"
    case let .invalidBase64(position):
      return "Invalid base64 byte sequence at position \(position)"
    }
  }
}
