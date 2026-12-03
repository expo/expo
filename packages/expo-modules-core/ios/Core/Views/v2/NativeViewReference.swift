// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI

/// A mounted view of Expo Modules API 2.0. It decodes from the host instance of the view, which is the value of
/// the view's ref in JavaScript, for example `ref.current`. The binding of a view function that `@ExpoView`
/// generates decodes it from the JavaScript `this` of the call. A `@JS` function can also take it as an argument.
/// Call ``call(_:)`` to use the view on the main actor, or ``withMountedView(_:)`` to use its `nonisolated` members on
/// the JavaScript thread. Both find the view by its tag in the `NativeViewRegistry` of the app context.
public struct NativeViewReference<View: AnyNativeUIKitView>: Sendable {
  /// The React tag of the view.
  public let tag: Int

  private weak let appContext: AppContext?

  /// Finds the view on the main actor and calls `body` with it. It throws when the view isn't mounted anymore, or when
  /// the view with the tag isn't a `View`.
  @MainActor
  public func call<Result: ~Copyable>(
    _ body: @MainActor (View) async throws -> sending Result
  ) async throws -> sending Result {
    let view = try withMountedView { $0 }
    return try await body(view)
  }

  /// Finds the view and calls `body` with it on the current thread, for example with the `nonisolated` members of the
  /// view on the JavaScript thread. It throws when the view isn't mounted, or when the view with the tag isn't a
  /// `View`. The `NativeViewRegistry` is locked only for the lookup, so `body` can find a view again, and the main
  /// thread can mount and unmount views while `body` runs. The view can unmount meanwhile, and `body` keeps it alive
  /// until it returns.
  public func withMountedView<Result: ~Copyable>(_ body: (View) throws -> Result) throws -> Result {
    guard let appContext else {
      throw Exceptions.AppContextLost()
    }
    guard let mountedView = appContext.nativeViewRegistry.mountedView(tag: tag) else {
      throw NativeViewNotFoundException((view: View._jsName, tag: tag))
    }
    guard let view = mountedView as? View else {
      let mountedType = type(of: mountedView)
      let mountedName = (mountedType as? any AnyNativeView.Type)?._jsName ?? String(describing: mountedType)
      throw NativeViewTypeMismatchException((expected: View._jsName, actual: mountedName, tag: tag))
    }
    return try body(view)
  }
}

extension NativeViewReference: JavaScriptDecodable {
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  /// Reads the tag of the view from `__nativeTag` of the host instance. It throws when the value isn't a host
  /// instance, for example when JavaScript calls a view function without the ref.
  @JavaScriptActor
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> Self
  {
    guard value.isObject() else {
      throw InvalidNativeViewReferenceException(View._jsName)
    }
    let nativeTag = runtime.coreRuntimeCache.nativeTagPropName {
      JavaScriptPropNameID(runtime, string: "__nativeTag")
    }
    let tag = value.getObject(in: runtime).getProperty(nativeTag)
    guard tag.isNumber(), let viewTag = Int(exactly: tag.getDouble()) else {
      throw InvalidNativeViewReferenceException(View._jsName)
    }
    return NativeViewReference(tag: viewTag, appContext: AppContext.from(runtime: runtime))
  }
}

internal final class InvalidNativeViewReferenceException: GenericException<String>, @unchecked Sendable {
  override var reason: String {
    "Expected the native view '\(param)', but got a value that isn't the ref of a view. Use the value of the ref of the view, for example 'ref.current'"
  }
}

internal final class NativeViewNotFoundException: GenericException<(view: String, tag: Int)>, @unchecked Sendable {
  override var reason: String {
    """
    Cannot find the native view '\(param.view)' (tag \(param.tag)) because it isn't mounted on the main thread. The \
    main thread mounts a new view after React runs the effects of the render that adds it, so using the view from \
    'useLayoutEffect' or 'useEffect' of that render fails, and so does using it after it unmounts. Use the view after \
    it mounts, for example from an event handler
    """
  }
}

internal final class NativeViewTypeMismatchException:
  GenericException<(expected: String, actual: String, tag: Int)>, @unchecked Sendable
{
  override var reason: String {
    """
    Expected the native view '\(param.expected)', but got the ref of a '\(param.actual)' view (tag \(param.tag)). Use \
    the ref of a '\(param.expected)' view
    """
  }
}
