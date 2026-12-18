// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI

// `ValueOrUndefined` decodes `undefined` as `.undefined` and any other value as the inner type, so with an
// optional inner type it tells `undefined` from `null`. It encodes `.undefined` as `undefined`.

extension ValueOrUndefined: JavaScriptDecodable where InnerType: JavaScriptDecodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return InnerType.decodableKinds.union(.undefined)
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> ValueOrUndefined<InnerType>
  {
    if value.isUndefined() {
      return .undefined
    }
    return .value(unwrapped: try InnerType.decode(value, in: runtime))
  }
}

extension ValueOrUndefined: JavaScriptEncodable where InnerType: JavaScriptEncodable {
  @JavaScriptActor
  public static func encode(_ value: ValueOrUndefined<InnerType>, in runtime: borrowing JavaScriptRuntime) throws
    -> JavaScriptValue
  {
    switch value {
    case .undefined:
      return JavaScriptValue.undefined()
    case .value(let unwrapped):
      return try InnerType.encode(unwrapped, in: runtime)
    }
  }

  @JavaScriptActor
  public static func encode(
    _ value: ValueOrUndefined<InnerType>,
    into slot: borrowing JavaScriptValue.Slot,
    in runtime: borrowing JavaScriptRuntime
  ) throws {
    switch value {
    case .undefined:
      slot.emplaceUndefined()
    case .value(let unwrapped):
      try InnerType.encode(unwrapped, into: slot, in: runtime)
    }
  }
}
