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
    do {
      let point = try CGPoint.decode(value, in: runtime)
      return UnitPoint(x: point.x, y: point.y)
    } catch _ as JavaScriptValue.TypeError {
      throw Conversions.ConvertingException<UnitPoint>(value.copied(in: runtime).getAny())
    }
  }

  @JavaScriptActor
  public static func encode(_ value: UnitPoint, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    return try CGPoint.encode(CGPoint(x: value.x, y: value.y), in: runtime)
  }
}
