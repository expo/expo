internal import ExpoModulesJSI_Cxx
internal import jsi

/// A Swift `Error` wrapping a JavaScript exception, used to throw to and from the JS world.
///
/// It can carry either a freshly created JS `Error` (from a message or a `JavaScriptThrowable`) or
/// an arbitrary thrown JS value, since JavaScript allows throwing any value, not only an `Error`
/// instance. When thrown out of a host function or used to reject a promise, the wrapped value
/// reaches JavaScript unchanged, preserving its identity.
///
/// - Important: The wrapped value is tied to its runtime and the JavaScript thread. As an `Error`
///   it may be caught on any thread, but reading its value or releasing it should happen on the
///   JavaScript thread while the runtime is alive.
public final class JavaScriptError: Error, CustomStringConvertible, Sendable {
  private let runtimeHandle: JavaScriptRuntimeHandle
  nonisolated(unsafe) private var pointee: facebook.jsi.JSError?
  nonisolated(unsafe) private var cachedMessage: String?

  internal init(_ runtimeHandle: JavaScriptRuntimeHandle, _ error: facebook.jsi.JSError) {
    self.runtimeHandle = runtimeHandle
    self.pointee = error
    registerWithRuntime()
  }

  internal init(_ runtime: borrowing JavaScriptRuntime, _ error: facebook.jsi.JSError) {
    self.runtimeHandle = runtime.handle
    self.pointee = error
    registerWithRuntime()
  }

  public init(_ runtime: borrowing JavaScriptRuntime, message: String) {
    self.runtimeHandle = runtime.handle
    self.pointee = facebook.jsi.JSError(runtime.pointee, message)
    self.cachedMessage = message
    registerWithRuntime()
  }

  /// Creates a JavaScript error referring to an arbitrary JS value. Unlike the message-based
  /// initializers, this does not mint a new `Error` instance: the value is thrown as-is, which
  /// matches JavaScript semantics where any value (not only an `Error`) can be thrown.
  public init(_ runtime: borrowing JavaScriptRuntime, value: consuming JavaScriptValue) {
    self.runtimeHandle = runtime.handle
    // The value is consumed, so its `jsi::Value` moves straight into the error without a clone.
    self.pointee = expo.errorFromValue(runtime.pointee, value.pointee)
    registerWithRuntime()
  }

  /// Creates a JavaScript error from a native error conforming to `JavaScriptThrowable`.
  /// Creates a proper JavaScript `Error` instance with `message` set, then attaches
  /// the optional `code` property to the error object.
  public init(_ runtime: borrowing JavaScriptRuntime, from error: any JavaScriptThrowable) {
    self.runtimeHandle = runtime.handle
    let jsError = facebook.jsi.JSError(runtime.pointee, error.message)

    // Attach the code property to the Error object when provided.
    if !error.code.isEmpty {
      let errorObject = JavaScriptValue(runtime, expo.valueFromError(runtime.pointee, jsError)).getObject()
      errorObject.setProperty("code", value: error.code)
    }
    self.pointee = jsError
    self.cachedMessage = error.message
    registerWithRuntime()
  }

  deinit {
    runtimeHandle.unregisterError(self) {
      pointee = nil
    }
  }

  private func registerWithRuntime() {
    if !runtimeHandle.registerError(self) {
      releaseOnTeardownLocked()
    }
  }

  internal func releaseOnTeardownLocked() {
    if let pointee {
      if cachedMessage == nil {
        cachedMessage = String(expo.messageFromError(pointee))
      }
      self.pointee = nil
    }
  }

  public var message: String {
    return runtimeHandle.withErrorLock {
      if let cachedMessage {
        return cachedMessage
      }
      guard let pointee else {
        return ""
      }
      let message = String(expo.messageFromError(pointee))
      cachedMessage = message
      return message
    }
  }

  public var description: String {
    return message
  }

  @usableFromInline
  internal func belongs(to runtime: borrowing JavaScriptRuntime) -> Bool {
    guard runtimeHandle === runtime.handle else {
      return false
    }
    return runtimeHandle.withErrorLock {
      return pointee != nil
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
    var jsiValue = facebook.jsi.Value.undefined()
    runtimeHandle.withErrorLock {
      guard let jsiRuntime = runtimeHandle.pointee, let pointee else {
        FatalError.runtimeLost()
      }
      jsiValue = expo.valueFromError(jsiRuntime, pointee)
    }
    return JavaScriptValue(runtimeHandle, jsiValue)
  }

  internal func toJSIValue(in jsiRuntime: facebook.jsi.IRuntime) -> facebook.jsi.Value {
    var jsiValue = facebook.jsi.Value.undefined()
    runtimeHandle.withErrorLock {
      guard let pointee else {
        FatalError.runtimeLost()
      }
      assert(
        runtimeHandle.pointee.map { unsafeBitCast($0, to: UnsafeRawPointer.self) }
          == unsafeBitCast(jsiRuntime, to: UnsafeRawPointer.self),
        "Cannot extract JSI error value for a different runtime"
      )
      jsiValue = expo.valueFromError(jsiRuntime, pointee)
    }
    return jsiValue
  }

  internal func toJSError() -> facebook.jsi.JSError {
    return runtimeHandle.withErrorLock {
      guard let pointee else {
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
