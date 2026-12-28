// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import SwiftUI

// The inset types convert to and from an object with a number for each edge, named like the Swift properties:
// `{ top, leading, bottom, trailing }` for SwiftUI `EdgeInsets` and `{ top, left, bottom, right }` for
// `UIEdgeInsets`. An edge that is missing or `undefined` decodes as 0, so `{ top: 8 }` insets only the top edge.

extension EdgeInsets: @retroactive JavaScriptDecodable, @retroactive JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> EdgeInsets
  {
    let names = ["top", "leading", "bottom", "trailing"]
    let edges = try decodeEdges(value, named: names, of: EdgeInsets.self, in: runtime)
    return EdgeInsets(top: edges[0], leading: edges[1], bottom: edges[2], trailing: edges[3])
  }

  @JavaScriptActor
  public static func encode(_ value: EdgeInsets, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    let object = runtime.createObject()
    try object.setProperty("top", encoding: value.top)
    try object.setProperty("leading", encoding: value.leading)
    try object.setProperty("bottom", encoding: value.bottom)
    try object.setProperty("trailing", encoding: value.trailing)
    return object.asValue()
  }
}

#if !os(macOS)
extension UIEdgeInsets: @retroactive JavaScriptDecodable, @retroactive JavaScriptEncodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> UIEdgeInsets
  {
    let edges = try decodeEdges(value, named: ["top", "left", "bottom", "right"], of: UIEdgeInsets.self, in: runtime)
    return UIEdgeInsets(top: edges[0], left: edges[1], bottom: edges[2], right: edges[3])
  }

  @JavaScriptActor
  public static func encode(_ value: UIEdgeInsets, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    let object = runtime.createObject()
    try object.setProperty("top", encoding: value.top)
    try object.setProperty("left", encoding: value.left)
    try object.setProperty("bottom", encoding: value.bottom)
    try object.setProperty("right", encoding: value.right)
    return object.asValue()
  }
}
#endif

/// Decodes the edges of an inset type from the properties of an object, with 0 for a missing edge. Throws
/// `ConvertingException` for a value that isn't an object, or for an edge that isn't a number.
@JavaScriptActor
private func decodeEdges<Insets>(
  _ value: borrowing JavaScriptBorrowedValue,
  named names: [String],
  of type: Insets.Type,
  in runtime: borrowing JavaScriptRuntime
) throws -> [CGFloat] {
  do {
    let object = try value.asObject(in: runtime)
    return try names.map { name in
      let edge = object.getProperty(name)
      return edge.isUndefined() ? 0 : try CGFloat.decode(edge, in: runtime)
    }
  } catch _ as JavaScriptValue.TypeError {
    throw Conversions.ConvertingException<Insets>(value.copied(in: runtime).getAny())
  }
}
