internal import ExpoModulesJSI_Cxx
internal import jsi

/// Gets the recently thrown `expo.CppError` that was not handled by Swift yet.
private func getCurrentCppError() -> expo.CppError? {
  if expo.CppError.hasCurrent() {
    return expo.CppError.takeCurrent()
  }
  return nil
}

/// Executes given block (calling potentially throwing C++ functions) and captures C++ exceptions
/// thrown within the block passed to `expo::CppError::tryCatch` call in C++.
internal func capturingCppErrors<R: ~Copyable>(
  in runtimeHandle: JavaScriptRuntimeHandle,
  _ block: () throws -> R
) throws -> R {
  let result: R = try block()
  if let cppError = getCurrentCppError() {
    throw JavaScriptError(runtimeHandle, cppError.jsError)
  }
  return result
}

/// Captures a pending `expo.CppError` from script evaluation and throws `ScriptEvaluationError`
/// directly, without registering a `JavaScriptError`.
internal func capturingEvalCppErrors<R: ~Copyable>(_ block: () throws -> R) throws -> R {
  let result: R = try block()
  if let cppError = getCurrentCppError() {
    throw ScriptEvaluationError(message: cppError.message)
  }
  return result
}

/// Drops the error that a C++ helper stored when it returned `false`, so that it doesn't reach a later
/// call on this thread.
@inline(__always)
internal func discardCppError() {
  _ = getCurrentCppError()
}

/// Throws the error that a C++ helper stored when it returned `false`.
@inline(__always)
internal func throwCppErrorUnlessSucceeded(_ succeeded: Bool, in runtimeHandle: JavaScriptRuntimeHandle) throws {
  // A call that succeeded reads no thread-local storage.
  if !succeeded, let cppError = getCurrentCppError() {
    throw JavaScriptError(runtimeHandle, cppError.jsError)
  }
}

/// Runs a Swift trampoline body called from a C++ host callback and forwards any thrown error
/// to `expo::CppError`'s thread-local storage so the C++ side can rethrow it as a `jsi::JSError`.
/// On the failure branch returns `undefined`, since the C++ side will overwrite it by throwing
/// the rethrown `jsi::JSError` before the value is observed by JS. Used by host function and
/// host object getter trampolines on a hot path, hence `@_transparent` to inline into the
/// caller and avoid a function-call boundary.
@_transparent
internal func forwardingSwiftErrorsToJS(
  runtime: JavaScriptRuntime,
  _ body: () throws -> facebook.jsi.Value
) -> facebook.jsi.Value {
  do {
    return try body()
  } catch {
    storeSwiftError(error, runtime: runtime)
    return .undefined()
  }
}

/// Overload for trampolines that write their result into the caller's slot themselves. Returns
/// whether an error was stored, so the C++ caller reads the thread-local error slot only then and
/// skips the thread-local access on every successful call.
@_transparent
internal func forwardingSwiftErrorsToJS(
  runtime: JavaScriptRuntime,
  _ body: () throws -> Void
) -> Bool {
  do {
    try body()
    return false
  } catch {
    storeSwiftError(error, runtime: runtime)
    return true
  }
}

/// Stores an error thrown by a host callback in `expo::CppError`'s thread-local slot for the C++
/// side to rethrow as a `jsi::JSError`. Kept out of line on purpose: the trampolines above inline
/// into every host callback, and with the error handling in their bodies the hot path carried the
/// stack frame and register saves that only these branches need.
@inline(never)
internal func storeSwiftError(_ error: any Error, runtime: JavaScriptRuntime) {
  switch error {
  case let jsError as JavaScriptError:
    if jsError.belongs(to: runtime) {
      expo.CppError.setCurrent(jsError.toJSError())
    } else {
      expo.CppError.setCurrent(runtime.pointee, std.string(jsError.message))
    }
  case let throwable as JavaScriptThrowable:
    expo.CppError.setCurrent(JavaScriptError.makeJSError(from: throwable, in: runtime))
  default:
    expo.CppError.setCurrent(runtime.pointee, std.string(String(describing: error)))
  }
}
