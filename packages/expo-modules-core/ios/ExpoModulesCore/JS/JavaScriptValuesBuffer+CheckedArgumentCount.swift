// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI

extension JavaScriptValuesBuffer {
  /// Returns the number of arguments that JavaScript passed to a function, for the bindings that the Expo Modules
  /// macros generate. A trailing `undefined` counts as left out, as it does for a JavaScript parameter with a default
  /// value, so the Swift parameter gets its default value. The count never goes below `required`.
  ///
  /// - Throws: `Exceptions.ArgumentsRangeMismatch` when the buffer has fewer than `required` values or more than
  ///   `maximum` values.
  @inlinable
  @discardableResult
  public func _checkedArgumentCount(functionName: String, required: Int, maximum: Int) throws -> Int {
    guard count >= required && count <= maximum else {
      throw Exceptions.ArgumentsRangeMismatch((functionName: functionName, received: count, required: required, maximum: maximum))
    }
    var passedCount = count
    while passedCount > required && borrowedValue(at: passedCount - 1).isUndefined() {
      passedCount -= 1
    }
    return passedCount
  }
}
