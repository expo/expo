// Copyright 2026-present 650 Industries. All rights reserved.

import CoreMedia
import ExpoModulesJSI

// `CMTime` converts to and from a number of seconds. An invalid or indefinite time encodes as `NaN`, and an
// infinite time as `Infinity` or `-Infinity`.

extension CMTime: @retroactive JavaScriptDecodable, @retroactive JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .number
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> CMTime
  {
    guard value.isNumber() else {
      throw Conversions.ConvertingException<CMTime>(value.copied(in: runtime).getAny())
    }
    // A timescale of nanoseconds keeps a number with up to 9 decimal places exact, so 1.5 seconds encodes back as
    // 1.5. The largest timescale, which the `Convertible` conformance uses, is odd and makes it 1.50000000023.
    return CMTime(seconds: value.getDouble(), preferredTimescale: 1_000_000_000)
  }

  @JavaScriptActor
  public static func encode(_ value: CMTime, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    return .number(value.seconds)
  }

  @JavaScriptActor
  public static func encode(
    _ value: CMTime,
    into slot: borrowing JavaScriptValue.Slot,
    in runtime: borrowing JavaScriptRuntime
  ) throws {
    slot.emplace(number: value.seconds)
  }
}
