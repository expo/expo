internal import ExpoModulesJSI_Cxx
internal import jsi

/// A Swift `Error` wrapping a JavaScript exception, used to throw to and from the JS world.
///
/// It can carry either a freshly created JS `Error` (from a message or a `JavaScriptThrowable`) or
/// an arbitrary thrown JS value, since JavaScript allows throwing any value, not only an `Error`
/// instance. When thrown out of a host function or used to reject a promise, the wrapped value
/// reaches JavaScript unchanged, preserving its identity.
///
/// - Important: Reading ``message`` or ``description`` and releasing the error are safe from any
///   thread and after runtime teardown. Calling ``toValue()`` requires the JavaScript thread while
///   the runtime is alive.
public final class JavaScriptError: Error, CustomStringConvertible, Sendable {
  /// Owns the underlying `jsi::JSError`. Registered with the runtime's ``LongLivedObjectCollection``
  /// so it is released on the JavaScript thread on `deinit` or during the teardown sweep.
  @JavaScriptActor
  private final class LongLivedState: LongLivedObject {
    let runtimeHandle: JavaScriptRuntimeHandle
    var pointee: facebook.jsi.JSError?

    init(runtimeHandle: JavaScriptRuntimeHandle, pointee: facebook.jsi.JSError) {
      self.runtimeHandle = runtimeHandle
      self.pointee = pointee
    }

    func allowRelease() {
      pointee = nil
    }
  }

  private let scheduler: JavaScriptRuntime.Scheduler
  private let longLivedState: LongLivedState
  // Raw `jsi::IRuntime` identity so `belongs(to:)` can compare across multiple wrappers of the same
  // runtime without touching actor-isolated state when called on a different runtime's thread.
  nonisolated(unsafe) private let runtimePointer: UnsafeRawPointer
  public let message: String

  private static func makeLongLivedState(
    _ error: facebook.jsi.JSError,
    in runtime: borrowing JavaScriptRuntime
  ) -> LongLivedState {
    let runtimeHandle = runtime.handle
    let longLivedObjects = runtime.longLivedObjects
    nonisolated(unsafe) let error = error
    return JavaScriptActor.assumeIsolated {
      let state = LongLivedState(runtimeHandle: runtimeHandle, pointee: error)
      longLivedObjects.add(state)
      return state
    }
  }

  internal convenience init(_ runtimeHandle: JavaScriptRuntimeHandle, _ error: facebook.jsi.JSError) {
    guard let runtime = runtimeHandle.runtime else {
      FatalError.runtimeLost()
    }
    self.init(runtime, error)
  }

  internal init(_ runtime: borrowing JavaScriptRuntime, _ error: facebook.jsi.JSError) {
    self.scheduler = runtime.scheduler
    self.runtimePointer = unsafeBitCast(runtime.pointee, to: UnsafeRawPointer.self)
    self.message = String(expo.messageFromError(error))
    self.longLivedState = Self.makeLongLivedState(error, in: runtime)
  }

  public init(_ runtime: borrowing JavaScriptRuntime, message: String) {
    self.scheduler = runtime.scheduler
    self.runtimePointer = unsafeBitCast(runtime.pointee, to: UnsafeRawPointer.self)
    self.message = message
    let error = facebook.jsi.JSError(runtime.pointee, message)
    self.longLivedState = Self.makeLongLivedState(error, in: runtime)
  }

  /// Creates a JavaScript error referring to an arbitrary JS value. Unlike the message-based
  /// initializers, this does not mint a new `Error` instance: the value is thrown as-is, which
  /// matches JavaScript semantics where any value (not only an `Error`) can be thrown.
  public init(_ runtime: borrowing JavaScriptRuntime, value: consuming JavaScriptValue) {
    self.scheduler = runtime.scheduler
    self.runtimePointer = unsafeBitCast(runtime.pointee, to: UnsafeRawPointer.self)
    // The value is consumed, so its `jsi::Value` moves straight into the error without a clone.
    let error = expo.errorFromValue(runtime.pointee, value.pointee)
    self.message = String(expo.messageFromError(error))
    self.longLivedState = Self.makeLongLivedState(error, in: runtime)
  }

  /// Creates a JavaScript error from a native error conforming to `JavaScriptThrowable`.
  /// Creates a proper JavaScript `Error` instance with `message` set, then attaches
  /// the optional `code` property to the error object.
  public init(_ runtime: borrowing JavaScriptRuntime, from error: any JavaScriptThrowable) {
    self.scheduler = runtime.scheduler
    self.runtimePointer = unsafeBitCast(runtime.pointee, to: UnsafeRawPointer.self)
    self.message = error.message
    let jsError = Self.makeJSError(from: error, in: runtime)
    self.longLivedState = Self.makeLongLivedState(jsError, in: runtime)
  }

  deinit {
    // Without a runtime, the teardown sweep has already released `pointee`.
    guard scheduler.mayBeAlive else {
      return
    }
    scheduler.scheduleRelease { [longLivedState] runtime in
      runtime.longLivedObjects.remove(longLivedState)
      longLivedState.allowRelease()
    }
  }

  /// Builds a `jsi::JSError` from a `JavaScriptThrowable` without registering a `JavaScriptError`.
  internal static func makeJSError(
    from error: any JavaScriptThrowable,
    in runtime: borrowing JavaScriptRuntime
  ) -> facebook.jsi.JSError {
    let jsError = facebook.jsi.JSError(runtime.pointee, error.message)
    if !error.code.isEmpty {
      let errorObject = JavaScriptValue(runtime, expo.valueFromError(runtime.pointee, jsError)).getObject()
      errorObject.setProperty("code", value: error.code)
    }
    return jsError
  }

  public var description: String {
    return message
  }

  @usableFromInline
  internal func belongs(to runtime: borrowing JavaScriptRuntime) -> Bool {
    guard runtimePointer == unsafeBitCast(runtime.pointee, to: UnsafeRawPointer.self) else {
      return false
    }
    return JavaScriptActor.assumeIsolated {
      return longLivedState.pointee != nil
    }
  }

  /// Returns the `JavaScriptError` representing an arbitrary native error. An existing
  /// `JavaScriptError` is returned unchanged so its wrapped value reaches JS as-is; a
  /// `JavaScriptThrowable` is routed through the code-preserving initializer above; any
  /// other error is stringified into a generic `Error`.
  @inlinable
  public static func from(_ error: any Error, in runtime: JavaScriptRuntime) -> JavaScriptError {
    if let jsError = error as? JavaScriptError, jsError.belongs(to: runtime) {
      return jsError
    }
    if let throwable = error as? JavaScriptThrowable {
      return JavaScriptError(runtime, from: throwable)
    }
    return JavaScriptError(runtime, message: String(describing: error))
  }

  /// Returns the error as a `JavaScriptValue`, which may be an arbitrary value rather than an
  /// `Error` instance when the error was created from one.
  public func toValue() -> JavaScriptValue {
    return JavaScriptActor.assumeIsolated {
      guard let jsiRuntime = longLivedState.runtimeHandle.pointee, let pointee = longLivedState.pointee else {
        FatalError.runtimeLost()
      }
      return JavaScriptValue(longLivedState.runtimeHandle, expo.valueFromError(jsiRuntime, pointee))
    }
  }

  internal func toJSIValue(in jsiRuntime: facebook.jsi.IRuntime) -> facebook.jsi.Value {
    nonisolated(unsafe) let jsiRuntime = jsiRuntime
    return JavaScriptActor.assumeIsolated {
      guard let pointee = longLivedState.pointee else {
        FatalError.runtimeLost()
      }
      assert(
        runtimePointer == unsafeBitCast(jsiRuntime, to: UnsafeRawPointer.self),
        "Cannot extract JSI error value for a different runtime"
      )
      return expo.valueFromError(jsiRuntime, pointee)
    }
  }

  internal func toJSError() -> facebook.jsi.JSError {
    return JavaScriptActor.assumeIsolated {
      guard let pointee = longLivedState.pointee else {
        FatalError.runtimeLost()
      }
      return pointee
    }
  }
}

public struct ScriptEvaluationError: Error {
  public var message: String
}

/// Makes `expo.CppError` conform to Swift's `Error` protocol so it can be caught
/// with `try/catch`, and exposes its message as a native Swift `String`.
///
/// The C++ `message` field is bridged to Swift as `_message` (a `std.string`)
/// via the `SWIFT_NAME(_message)` annotation in `CppError.h`. This extension
/// wraps it in a Swift `String` for cleaner call-site usage.
extension expo.CppError: Error {
  public var message: String {
    return String(_getMessage())
  }
}

/// Code outside this module cannot name `expo.CppError`, so the description is its only way to read
/// the message of an error that a JavaScript call threw.
extension expo.CppError: CustomStringConvertible {
  public var description: String {
    return message
  }
}
