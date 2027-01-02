// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI

// `RawJSON` decodes any JSON-serializable JavaScript value through `JSON.stringify` and encodes
// directly through JSI's native UTF-8 JSON parser (`JavaScriptValue.fromJSON(_:in:)`).

extension RawJSON: JavaScriptDecodable, JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return [.null, .bool, .number, .string, .object]
  }

  @JavaScriptActor
  public static func decode(
    _ value: borrowing JavaScriptBorrowedValue,
    in runtime: borrowing JavaScriptRuntime
  ) throws -> RawJSON {
    if value.isUndefined() || value.isSymbol() || value.isBigInt() || value.isFunction() {
      throw RawJSONNotSerializableException()
    }
    guard let json = try value.copied(in: copy runtime).jsonStringify() else {
      throw RawJSONNotSerializableException()
    }
    return RawJSON(json)
  }

  @JavaScriptActor
  public static func encode(_ value: RawJSON, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    return try JavaScriptValue.fromJSON(value.data, in: runtime)
  }
}
