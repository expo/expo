// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI

/// A mounted view of Expo Modules API 2.0. It decodes from the host instance of the view, which is the value of
/// the view's ref in JavaScript, for example `ref.current`. The binding of a view function that `@ExpoView`
/// generates decodes it from the JavaScript `this` of the call. A `@JS` function can also take it as an argument.
/// Call ``call(_:)`` to use the view on the main actor, or ``withMountedView(_:)`` to use its `nonisolated` members on
/// the JavaScript thread. Both find the view by its tag in the same map of mounted views.
public struct NativeViewReference<View: AnyNativeUIKitView>: Sendable {
  /// The React tag of the view.
  public let tag: Int

  private weak let appContext: AppContext?

  /// Finds the view on the main actor and calls `body` with it. It throws when the view isn't mounted anymore.
  @MainActor
  public func call<Result>(_ body: @MainActor (View) async throws -> sending Result) async throws -> sending Result {
    // The main thread can hold the view after the lookup, since the main thread releases it.
    let view = try withMountedView { $0 }
    return try await body(view)
  }

  /// Finds the view and calls `body` with it on the current thread, for example with the `nonisolated` members of the
  /// view on the JavaScript thread. It throws when the view isn't mounted. The view stays mounted while `body` runs, so
  /// keep `body` short.
  public func withMountedView<Result>(_ body: (View) throws -> Result) throws -> Result {
    guard let appContext else {
      throw Exceptions.AppContextLost()
    }
    return try appContext.mountedNativeViews.withView(tag: tag, ofType: View.self) { view in
      guard let view else {
        throw NativeViewNotFoundException((view: View._jsName, tag: tag))
      }
      return try body(view)
    }
  }
}

extension NativeViewReference: JavaScriptDecodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  /// Reads the tag of the view from `__nativeTag` of the host instance. It throws when the value isn't a host
  /// instance, for example when JavaScript calls a view function without the ref.
  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptUnownedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> Self
  {
    guard value.isObject() else {
      throw InvalidNativeViewReferenceException(View._jsName)
    }
    let tag = value.getObject(in: runtime).getProperty(JavaScriptPropNameID.cached(runtime, "__nativeTag"))
    guard tag.isNumber(), let viewTag = Int(exactly: tag.getDouble()) else {
      throw InvalidNativeViewReferenceException(View._jsName)
    }
    return NativeViewReference(tag: viewTag, appContext: AppContext.from(runtime: runtime))
  }
}

internal final class InvalidNativeViewReferenceException: GenericException<String>, @unchecked Sendable {
  override var reason: String {
    "Expected the native view '\(param)', but got a value that isn't a mounted view. Use the value of the ref of the view, for example 'ref.current'"
  }
}

internal final class NativeViewNotFoundException: GenericException<(view: String, tag: Int)>, @unchecked Sendable {
  override var reason: String {
    "Cannot find a mounted native view '\(param.view)' with the tag \(param.tag). The view was probably unmounted. Use the view only while its component is mounted"
  }
}
