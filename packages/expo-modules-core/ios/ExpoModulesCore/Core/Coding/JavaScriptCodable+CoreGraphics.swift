// Copyright 2026-present 650 Industries. All rights reserved.

import CoreGraphics
import ExpoModulesJSI

// The CoreGraphics geometry types convert like they do in the module definition DSL. Each one encodes to an
// object with a number for each of its fields, such as `{ x, y }` for a `CGPoint`. It decodes from that object,
// or from an array of the numbers in the same order, such as `[x, y]`.

extension CGPoint: @retroactive JavaScriptDecodable, @retroactive JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> CGPoint
  {
    let fields = try decodeGeometryFields(value, named: ["x", "y"], of: CGPoint.self, in: runtime)
    return CGPoint(x: fields[0], y: fields[1])
  }

  @JavaScriptActor
  public static func encode(_ value: CGPoint, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    let object = runtime.createObject()
    try object.setProperty("x", encoding: value.x)
    try object.setProperty("y", encoding: value.y)
    return object.asValue()
  }
}

extension CGSize: @retroactive JavaScriptDecodable, @retroactive JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> CGSize
  {
    let fields = try decodeGeometryFields(value, named: ["width", "height"], of: CGSize.self, in: runtime)
    return CGSize(width: fields[0], height: fields[1])
  }

  @JavaScriptActor
  public static func encode(_ value: CGSize, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    let object = runtime.createObject()
    try object.setProperty("width", encoding: value.width)
    try object.setProperty("height", encoding: value.height)
    return object.asValue()
  }
}

extension CGVector: @retroactive JavaScriptDecodable, @retroactive JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> CGVector
  {
    let fields = try decodeGeometryFields(value, named: ["dx", "dy"], of: CGVector.self, in: runtime)
    return CGVector(dx: fields[0], dy: fields[1])
  }

  @JavaScriptActor
  public static func encode(_ value: CGVector, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    let object = runtime.createObject()
    try object.setProperty("dx", encoding: value.dx)
    try object.setProperty("dy", encoding: value.dy)
    return object.asValue()
  }
}

extension CGRect: @retroactive JavaScriptDecodable, @retroactive JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> CGRect
  {
    let fields = try decodeGeometryFields(value, named: ["x", "y", "width", "height"], of: CGRect.self, in: runtime)
    return CGRect(x: fields[0], y: fields[1], width: fields[2], height: fields[3])
  }

  /// Encodes the standardized rectangle, so the width and the height are never negative.
  @JavaScriptActor
  public static func encode(_ value: CGRect, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    let object = runtime.createObject()
    try object.setProperty("x", encoding: value.minX)
    try object.setProperty("y", encoding: value.minY)
    try object.setProperty("width", encoding: value.width)
    try object.setProperty("height", encoding: value.height)
    return object.asValue()
  }
}

/// Decodes the fields of a geometry type: from the properties of an object, or from an array with one element
/// for each field. Throws `ConvertingException` that names `type` for any other value, for an array of another
/// length, or for a field that isn't a number.
@JavaScriptActor
internal func decodeGeometryFields<Geometry>(
  _ value: borrowing JavaScriptBorrowedValue,
  named names: [String],
  of type: Geometry.Type,
  in runtime: borrowing JavaScriptRuntime
) throws -> [CGFloat] {
  do {
    if value.isArray() {
      let array = value.getArray(in: runtime)
      guard array.length == names.count else {
        throw Conversions.ConvertingException<Geometry>(value.copied(in: runtime).getAny())
      }
      return try (0..<names.count).map { index in
        return try CGFloat.decode(array.getValue(at: index), in: runtime)
      }
    }
    let object = try value.asObject(in: runtime)
    return try names.map { name in
      return try CGFloat.decode(object.getProperty(name), in: runtime)
    }
  } catch _ as JavaScriptValue.TypeError {
    throw Conversions.ConvertingException<Geometry>(value.copied(in: runtime).getAny())
  }
}
