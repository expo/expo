// Copyright 2026-present 650 Industries. All rights reserved.

// `Duration` converts to and from a number of seconds, like `Duration` in Kotlin. A fraction of a second keeps
// the precision of a `Double`.

extension Duration: JavaScriptCodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .number
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> Duration
  {
    let seconds = try value.asDouble()
    // `Duration.seconds(_:)` traps for a value that is not finite or that doesn't fit its 128-bit count of
    // attoseconds. The limit is the range of `components.seconds`, which is an `Int64`.
    guard seconds.isFinite, seconds.magnitude < 0x1p63 else {
      throw JavaScriptValue.TypeError(
        type: Duration.self,
        reason: "Expected a finite number of seconds for 'Duration', but got \(seconds)"
      )
    }
    return .seconds(seconds)
  }

  @JavaScriptActor
  public static func encode(_ value: Duration, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    return .number(seconds(of: value))
  }

  @JavaScriptActor
  public static func encode(
    _ value: Duration,
    into slot: borrowing JavaScriptValue.Slot,
    in runtime: borrowing JavaScriptRuntime
  ) throws {
    slot.emplace(number: seconds(of: value))
  }

  private static func seconds(of duration: Duration) -> Double {
    let (seconds, attoseconds) = duration.components
    return Double(seconds) + Double(attoseconds) * 1e-18
  }
}
