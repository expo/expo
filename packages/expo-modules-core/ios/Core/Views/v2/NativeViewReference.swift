// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI

/// A mounted view of Expo Modules v2 that JavaScript calls a view function on. The binding that `@ExpoView`
/// generates for a `@JS` function reads it from the JavaScript `this` of the call, which is the host instance
/// of the view, and calls the function on the view with ``call(_:)``.
public struct NativeViewReference<View: AnyNativeUIKitView>: Sendable {
  /// The React tag of the view.
  public let tag: Int

  /// The JavaScript name of the function, for the errors.
  private let functionName: String

  private weak let appContext: AppContext?

  /// Reads the tag of the view from `__nativeTag` of the host instance that JavaScript calls the function on.
  /// It throws when `this` isn't a host instance, for example when JavaScript calls the function without the ref.
  @JavaScriptActor
  public init(
    this: borrowing JavaScriptUnownedValue,
    function functionName: String,
    in runtime: borrowing JavaScriptRuntime
  ) throws {
    guard this.isObject() else {
      throw NativeViewReferenceMissingException((function: functionName, view: View._jsName))
    }
    let tag = this.getObject(in: runtime).getProperty(JavaScriptPropNameID.cached(runtime, "__nativeTag"))
    guard tag.isNumber(), let viewTag = Int(exactly: tag.getDouble()) else {
      throw NativeViewReferenceMissingException((function: functionName, view: View._jsName))
    }
    self.tag = viewTag
    self.functionName = functionName
    self.appContext = AppContext.from(runtime: runtime)
  }

  /// Finds the view on the main actor and calls `body` with it. It throws when the view isn't mounted anymore.
  @MainActor
  public func call<Result>(_ body: @MainActor (View) async throws -> sending Result) async throws -> sending Result {
    guard let appContext else {
      throw Exceptions.AppContextLost()
    }
    guard let view = appContext.findView(withTag: tag, ofType: View.self) else {
      throw NativeViewNotFoundException((function: functionName, view: View._jsName, tag: tag))
    }
    return try await body(view)
  }
}

internal final class NativeViewReferenceMissingException:
  GenericException<(function: String, view: String)>, @unchecked Sendable
{
  override var reason: String {
    "Cannot call the function '\(param.function)' of the native view '\(param.view)', because it isn't called on a mounted view. Call it on the ref of the view, for example 'ref.current.\(param.function)()'"
  }
}

internal final class NativeViewNotFoundException:
  GenericException<(function: String, view: String, tag: Int)>, @unchecked Sendable
{
  override var reason: String {
    "Cannot call the function '\(param.function)' of the native view '\(param.view)', because no mounted view of this type has the tag \(param.tag). The view was probably unmounted before the call. Call the function only while the component is mounted"
  }
}
