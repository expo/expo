// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation

// `UUID` converts to and from a string, like `UUID` in Kotlin. It decodes from the form with hyphens, in
// uppercase or lowercase letters, and encodes to lowercase, which is the form that `crypto.randomUUID()` returns.

extension UUID: JavaScriptCodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .string
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> UUID
  {
    let string = try value.asString()
    guard let uuid = UUID(uuidString: string) else {
      throw JavaScriptValue.TypeError(
        type: UUID.self,
        reason: "Expected a UUID with hyphens, such as '123e4567-e89b-12d3-a456-426614174000', but got '\(string)'"
      )
    }
    return uuid
  }

  @JavaScriptActor
  public static func encode(_ value: UUID, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    return try String.encode(value.uuidString.lowercased(), in: runtime)
  }

  @JavaScriptActor
  public static func encode(
    _ value: UUID,
    into slot: borrowing JavaScriptValue.Slot,
    in runtime: borrowing JavaScriptRuntime
  ) throws {
    try String.encode(value.uuidString.lowercased(), into: slot, in: runtime)
  }
}
