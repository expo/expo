// Copyright 2021-present 650 Industries. All rights reserved.

import Foundation

public struct StructuredDecimal: Sendable, Hashable, Comparable, CustomStringConvertible {
  public static let minScaledValue: Int64 = -999_999_999_999_999
  public static let maxScaledValue: Int64 = 999_999_999_999_999
  public static let scale: Int64 = 1000

  public let scaledValue: Int64

  public init(scaledValue: Int64) throws(StructuredHeadersError) {
    guard (Self.minScaledValue...Self.maxScaledValue).contains(scaledValue) else {
      throw .numberOutOfRange(scaledValue)
    }
    self.scaledValue = scaledValue
  }

  public init(_ value: Double) throws(StructuredHeadersError) {
    guard value.isFinite else {
      throw .invalidDecimal(String(value))
    }
    if abs(value) < 0.0001 {
      self.init(uncheckedScaledValue: 0)
      return
    }
    guard abs(value) < 1_000_000_000_000.0 else {
      throw .invalidDecimal(String(value))
    }
    try self.init(Decimal(value))
  }

  public init(_ value: Decimal) throws(StructuredHeadersError) {
    guard !value.isNaN else {
      throw .invalidDecimal("NaN")
    }
    guard value > Decimal(-1_000_000_000_000) && value < Decimal(1_000_000_000_000) else {
      throw .invalidDecimal("\(value)")
    }
    var scaled = value * Decimal(Self.scale)
    var rounded = Decimal()
    NSDecimalRound(&rounded, &scaled, 0, .bankers)
    guard !rounded.isNaN,
      rounded >= Decimal(Self.minScaledValue) && rounded <= Decimal(Self.maxScaledValue),
      let intValue = Int64(rounded.description) else {
      throw .invalidDecimal("\(value)")
    }
    self.scaledValue = intValue == 0 ? 0 : intValue
  }

  internal init(uncheckedScaledValue: Int64) {
    self.scaledValue = uncheckedScaledValue == 0 ? 0 : uncheckedScaledValue
  }

  public var doubleValue: Double {
    Double(scaledValue) / 1000.0
  }

  public var decimalValue: Decimal {
    Decimal(scaledValue) / Decimal(Self.scale)
  }

  public var description: String {
    var output = ""
    serialize(into: &output)
    return output
  }

  internal func serialize(into output: inout String) {
    if scaledValue < 0 {
      output.append("-")
    }
    let absValue = scaledValue.magnitude
    let integerPart = absValue / 1000
    let fractionalPart = absValue % 1000

    output.append(String(integerPart))
    output.append(".")

    if fractionalPart == 0 {
      output.append("0")
      return
    }

    let d1 = UInt8(fractionalPart / 100)
    let d2 = UInt8((fractionalPart / 10) % 10)
    let d3 = UInt8(fractionalPart % 10)

    let zero = UInt8(ascii: "0")
    output.append(Character(UnicodeScalar(zero + d1)))
    if d2 != 0 || d3 != 0 {
      output.append(Character(UnicodeScalar(zero + d2)))
    }
    if d3 != 0 {
      output.append(Character(UnicodeScalar(zero + d3)))
    }
  }

  public static func < (lhs: StructuredDecimal, rhs: StructuredDecimal) -> Bool {
    lhs.scaledValue < rhs.scaledValue
  }
}
