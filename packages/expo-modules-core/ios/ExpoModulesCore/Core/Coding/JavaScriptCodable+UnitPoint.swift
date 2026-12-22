// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import SwiftUI

// `UnitPoint` converts like `CGPoint`: to `{ x, y }`, and from that object or from an array `[x, y]`.

extension UnitPoint: @retroactive JavaScriptDecodable, @retroactive JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return CGPoint.decodableKinds
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> UnitPoint
  {
    let fields = try decodeGeometryFields(value, named: ["x", "y"], of: UnitPoint.self, in: runtime)
    return UnitPoint(x: fields[0], y: fields[1])
  }

  @JavaScriptActor
  public static func encode(_ value: UnitPoint, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    return try CGPoint.encode(CGPoint(x: value.x, y: value.y), in: runtime)
  }
}
