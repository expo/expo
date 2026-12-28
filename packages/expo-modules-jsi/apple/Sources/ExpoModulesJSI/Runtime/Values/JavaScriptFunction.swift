// Copyright 2025-present 650 Industries. All rights reserved.

internal import ExpoModulesJSI_Cxx
internal import jsi

public struct JavaScriptFunction: JavaScriptType, ~Copyable {
  /// Handle to the runtime the function belongs to.
  internal let runtimeHandle: JavaScriptRuntimeHandle
  /// Mutable so that ``takeValue()`` can move the engine value out of a consumed function.
  internal var pointee: facebook.jsi.Function

  /// The runtime the function belongs to, or `nil` if it has been deallocated. Prefer ``jsiRuntime``
  /// on hot paths: it costs no reference counting.
  internal var runtime: JavaScriptRuntime? {
    return runtimeHandle.runtime
  }

  /// The engine runtime the function belongs to, or `nil` if the runtime has been deallocated.
  internal var jsiRuntime: facebook.jsi.IRuntime? {
    return runtimeHandle.pointee
  }

  /// Whether the function belongs to the given runtime, the runtime that created it. Use it only with the runtime it
  /// belongs to, on the thread of that runtime.
  public func belongs(to runtime: borrowing JavaScriptRuntime) -> Bool {
    return runtimeHandle === runtime.handle
  }

  internal init(_ runtime: borrowing JavaScriptRuntime, _ pointee: consuming facebook.jsi.Function) {
    self.runtimeHandle = runtime.handle
    self.pointee = pointee
  }

  /// Creates a function from an existing JSI function, which belongs to the runtime behind `runtimeHandle`.
  internal init(_ runtimeHandle: JavaScriptRuntimeHandle, _ pointee: consuming facebook.jsi.Function) {
    self.runtimeHandle = runtimeHandle
    self.pointee = pointee
  }

  // MARK: - Calling
  /// In theory `call(this:arguments:)` and `call(arguments:)` could be combined into one with optional `this`,
  /// however it would require consuming `this` that we rather want to avoid (unwrapping is consuming).
  /// If `this` is consumed, something obvious like `object.getPropertyAsFunction("fn").call(this: object)` would be impossible.

  /// Calls the function with the given `this` object and buffer of arguments.
  @discardableResult
  public func call(this: borrowing JavaScriptObject, arguments: consuming JavaScriptValuesBuffer? = nil) throws
    -> JavaScriptValue
  {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return try capturingCppErrors(in: runtimeHandle) {
      return JavaScriptValue(
        runtimeHandle,
        expo.callFunctionWithThis(jsiRuntime, pointee, this.pointee, arguments?.baseAddress, arguments?.count ?? 0)
      )
    }
  }

  /// Calls the function with the given buffer of arguments.
  @discardableResult
  public func call(arguments: consuming JavaScriptValuesBuffer? = nil) throws -> JavaScriptValue {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return try capturingCppErrors(in: runtimeHandle) {
      return JavaScriptValue(
        runtimeHandle,
        expo.callFunction(jsiRuntime, pointee, arguments?.baseAddress, arguments?.count ?? 0)
      )
    }
  }

  /// Calls the function with a single borrowed argument. The argument's `jsi::Value` is passed
  /// straight to the call, without copying it into an owned value or an arguments buffer.
  @discardableResult
  internal func call(argument: borrowing JavaScriptValue) throws -> JavaScriptValue {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    // `withUnsafeBytes(of:)` rather than `withUnsafePointer(to:)`; see `JavaScriptValue.withUnsafePointee(_:)`.
    return try withUnsafeBytes(of: argument.pointee) { bytes in
      let jsiArgument = bytes.baseAddress!.assumingMemoryBound(to: facebook.jsi.Value.self)
      return try capturingCppErrors(in: runtimeHandle) {
        return JavaScriptValue(runtimeHandle, expo.callFunction(jsiRuntime, pointee, jsiArgument, 1))
      }
    }
  }

  /// Calls the function with the given `this` object and a single borrowed argument, passed the same
  /// way as in ``call(argument:)``.
  @discardableResult
  internal func call(this: borrowing JavaScriptObject, argument: borrowing JavaScriptValue) throws -> JavaScriptValue {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return try withUnsafeBytes(of: argument.pointee) { bytes in
      let jsiArgument = bytes.baseAddress!.assumingMemoryBound(to: facebook.jsi.Value.self)
      return try capturingCppErrors(in: runtimeHandle) {
        return JavaScriptValue(
          runtimeHandle,
          expo.callFunctionWithThis(jsiRuntime, pointee, this.pointee, jsiArgument, 1)
        )
      }
    }
  }

  /// Calls the function with the given `this` object and arguments. Each argument is encoded straight into
  /// a buffer on the stack.
  ///
  /// Parameter packs accept copyable types only. To pass a `JavaScriptValue` or another non-copyable value,
  /// call ``call(this:arguments:)`` with a ``JavaScriptValuesBuffer``.
  @inlinable
  @discardableResult
  @JavaScriptActor
  public func call<each T: JavaScriptEncodable>(this: borrowing JavaScriptObject, arguments: repeat each T) throws
    -> JavaScriptValue
  {
    var count = 0
    for _ in repeat each arguments {
      count += 1
    }
    return try call(this: this, argumentCount: count) { buffer, runtime in
      var index = 0
      for argument in repeat each arguments {
        try buffer.emplace(argument, at: index, in: runtime)
        index += 1
      }
    }
  }

  /// Calls the function with the given arguments. Each argument is encoded straight into a buffer on the stack.
  ///
  /// Parameter packs accept copyable types only. To pass a `JavaScriptValue` or another non-copyable value,
  /// call ``call(arguments:)`` with a ``JavaScriptValuesBuffer``, or ``call(argumentCount:emplacing:)``.
  @inlinable
  @discardableResult
  @JavaScriptActor
  public func call<each T: JavaScriptEncodable>(arguments: repeat each T) throws -> JavaScriptValue {
    // Inlinable, so the encodes specialize for the argument types in the caller's module.
    var count = 0
    for _ in repeat each arguments {
      count += 1
    }
    return try call(argumentCount: count) { buffer, runtime in
      var index = 0
      for argument in repeat each arguments {
        try buffer.emplace(argument, at: index, in: runtime)
        index += 1
      }
    }
  }

  /// Calls the function with `argumentCount` arguments. The `emplacing` closure encodes the arguments and
  /// moves each one into the buffer with ``JavaScriptValuesBuffer/emplace(_:at:in:)``. Slots that it
  /// doesn't fill pass `undefined`.
  @discardableResult
  public func call(
    argumentCount: Int,
    emplacing: @JavaScriptActor (borrowing JavaScriptValuesBuffer, borrowing JavaScriptRuntime) throws -> Void
  ) throws -> JavaScriptValue {
    guard let runtime else {
      FatalError.runtimeLost()
    }
    return try JavaScriptValuesBuffer.withEmplacedValues(
      count: argumentCount,
      in: runtime,
      emplacing: emplacing
    ) { arguments in
      return try call(arguments: arguments)
    }
  }

  /// Calls the function like ``call(argumentCount:emplacing:)``, with the given `this` object.
  @usableFromInline
  internal func call(
    this: borrowing JavaScriptObject,
    argumentCount: Int,
    emplacing: @JavaScriptActor (borrowing JavaScriptValuesBuffer, borrowing JavaScriptRuntime) throws -> Void
  ) throws -> JavaScriptValue {
    guard let runtime else {
      FatalError.runtimeLost()
    }
    return try JavaScriptValuesBuffer.withEmplacedValues(
      count: argumentCount,
      in: runtime,
      emplacing: emplacing
    ) { arguments in
      return try call(this: this, arguments: arguments)
    }
  }

  /// Calls the function like ``call(argumentCount:emplacing:)`` and decodes its result as `R`.
  public func call<R: JavaScriptDecodable & ~Copyable>(
    argumentCount: Int,
    returning: R.Type,
    emplacing: @JavaScriptActor (borrowing JavaScriptValuesBuffer, borrowing JavaScriptRuntime) throws -> Void
  ) throws -> R {
    guard let runtime else {
      FatalError.runtimeLost()
    }
    return try JavaScriptValuesBuffer.withEmplacedValues(
      count: argumentCount,
      in: runtime,
      emplacing: emplacing
    ) { arguments in
      let result = try call(arguments: arguments)
      return try JavaScriptActor.assumeIsolated {
        try R.decode(result, in: runtime)
      }
    }
  }

  /// Calls the function like ``call(argumentCount:emplacing:)`` in `runtime`, the runtime of the function,
  /// and passes its result to `withResult` without making an owned value of it.
  @usableFromInline
  internal func call(
    argumentCount: Int,
    in runtime: JavaScriptRuntime,
    emplacing: @JavaScriptActor (borrowing JavaScriptValuesBuffer, borrowing JavaScriptRuntime) throws -> Void,
    withResult:
      @JavaScriptActor (borrowing JavaScriptBorrowedValue, borrowing JavaScriptRuntime) throws
      -> Void = { _, _ in }
  ) throws {
    // The arguments and the result live on the stack. All slots hold `undefined` first, so they stay
    // valid to destroy when an encode or the call throws. This part is nonisolated: an isolated closure
    // passed to the standard library checks the current executor on every call.
    try withUnsafeTemporaryAllocation(of: facebook.jsi.Value.self, capacity: argumentCount + 1) { storage in
      // The isolated closures below run synchronously on this thread.
      nonisolated(unsafe) let arguments = storage.baseAddress!
      nonisolated(unsafe) let result = arguments + argumentCount
      for index in 0...argumentCount {
        expo.emplaceUndefined(arguments + index)
      }
      defer {
        expo.destroyValues(arguments, argumentCount + 1)
      }
      try JavaScriptActor.assumeIsolated {
        try emplacing(JavaScriptValuesBuffer(runtime, start: arguments, count: argumentCount), runtime)
      }
      try throwCppErrorUnlessSucceeded(
        expo.callFunctionInto(runtime.pointee, pointee, arguments, argumentCount, result),
        in: runtimeHandle
      )
      try JavaScriptActor.assumeIsolated {
        try withResult(JavaScriptBorrowedValue(runtime.pointee, result), runtime)
      }
    }
  }

  /// Calls the function like ``call(argumentCount:in:emplacing:withResult:)`` and returns what
  /// `withResult` returns.
  @inlinable
  @JavaScriptActor
  internal func call<R: ~Copyable>(
    argumentCount: Int,
    in runtime: JavaScriptRuntime,
    emplacing: @JavaScriptActor (borrowing JavaScriptValuesBuffer, borrowing JavaScriptRuntime) throws -> Void,
    withResult: @JavaScriptActor (borrowing JavaScriptBorrowedValue, borrowing JavaScriptRuntime) throws -> R
  ) throws -> R {
    // Inlinable, so it specializes in the caller's module, while the call it wraps stays non-generic.
    var value: R?
    try call(argumentCount: argumentCount, in: runtime, emplacing: emplacing) { result, runtime in
      value = try withResult(result, runtime)
    }
    // `call` returns only after `withResult` set the value.
    return value.take()!
  }

  /// Calls the function as a constructor with the given buffer of arguments. It's like calling a function with the `new` keyword.
  public func callAsConstructor(_ arguments: consuming JavaScriptValuesBuffer? = nil) throws -> JavaScriptValue {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return try capturingCppErrors(in: runtimeHandle) {
      let jsiResult = expo.callAsConstructor(jsiRuntime, pointee, arguments?.baseAddress, arguments?.count ?? 0)
      return JavaScriptValue(runtimeHandle, jsiResult)
    }
  }

  /// Calls the function as a constructor with a single borrowed argument, passed the same way as in
  /// ``call(argument:)``.
  @usableFromInline
  internal func callAsConstructor(argument: borrowing JavaScriptValue) throws -> JavaScriptValue {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    // `withUnsafeBytes(of:)` rather than `withUnsafePointer(to:)`; see `JavaScriptValue.withUnsafePointee(_:)`.
    return try withUnsafeBytes(of: argument.pointee) { bytes in
      let jsiArgument = bytes.baseAddress!.assumingMemoryBound(to: facebook.jsi.Value.self)
      return try capturingCppErrors(in: runtimeHandle) {
        return JavaScriptValue(runtimeHandle, expo.callAsConstructor(jsiRuntime, pointee, jsiArgument, 1))
      }
    }
  }

  /// Calls the function as a constructor with the given arguments. It's like calling a function with the `new` keyword.
  ///
  /// Parameter packs accept copyable types only. To pass a `JavaScriptValue` or another non-copyable value,
  /// call ``callAsConstructor(_:)`` with a ``JavaScriptValuesBuffer``.
  @inlinable
  @JavaScriptActor
  public func callAsConstructor<each T: JavaScriptEncodable>(_ arguments: repeat each T) throws -> JavaScriptValue {
    var count = 0
    for _ in repeat each arguments {
      count += 1
    }
    return try callAsConstructor(argumentCount: count) { buffer, runtime in
      var index = 0
      for argument in repeat each arguments {
        try buffer.emplace(argument, at: index, in: runtime)
        index += 1
      }
    }
  }

  /// Calls the function as a constructor with `argumentCount` arguments, which the `emplacing` closure
  /// moves into the buffer as in ``call(argumentCount:emplacing:)``.
  @usableFromInline
  internal func callAsConstructor(
    argumentCount: Int,
    emplacing: @JavaScriptActor (borrowing JavaScriptValuesBuffer, borrowing JavaScriptRuntime) throws -> Void
  ) throws -> JavaScriptValue {
    guard let runtime else {
      FatalError.runtimeLost()
    }
    return try JavaScriptValuesBuffer.withEmplacedValues(
      count: argumentCount,
      in: runtime,
      emplacing: emplacing
    ) { arguments in
      return try callAsConstructor(arguments)
    }
  }

  // MARK: - Conversions

  public func asValue() -> JavaScriptValue {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    assert(runtime?.isOnOwningThread() ?? true, "A JavaScript value was copied off its runtime's JavaScript thread")
    return JavaScriptValue(runtimeHandle, expo.valueFromFunction(jsiRuntime, pointee))
  }

  /// Moves the function into a `JavaScriptValue`, without the clone that ``asValue()`` makes.
  public consuming func takeValue() -> JavaScriptValue {
    return JavaScriptValue(runtimeHandle, expo.takeValueFromFunction(&pointee))
  }

  /// Returns the function as a `facebook.jsi.Value` instance.
  internal func asJSIValue() -> facebook.jsi.Value {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return expo.valueFromFunction(jsiRuntime, pointee)
  }

  public func asObject() -> JavaScriptObject {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return JavaScriptObject(runtimeHandle, expo.objectFromFunction(jsiRuntime, pointee))
  }
}

extension JavaScriptFunction: JavaScriptRepresentable {
  public static func fromJavaScriptValue(_ value: borrowing JavaScriptValue) -> JavaScriptFunction {
    return value.getFunction()
  }

  public func toJavaScriptValue(in runtime: JavaScriptRuntime) -> JavaScriptValue {
    return asValue()
  }
}

// MARK: - JavaScriptCodable

// A `JavaScriptFunction` argument receives the JS value unconverted, like `JavaScriptValue`, but checked for
// its kind: decoding anything else throws a `TypeError`. A function is an object to `JavaScriptValueKinds`,
// so the kind check alone can't skip the other objects.
//
// The borrowed overload is the one a host function argument takes: it reads the kind off the borrowed
// `jsi::Value` and clones it straight into the wrapper, where the default would first clone it into an
// owning `JavaScriptValue` and then again into the wrapper.
extension JavaScriptFunction: JavaScriptCodable {
  @inlinable
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  @JavaScriptActor
  @inlinable
  public static func decode(_ value: borrowing JavaScriptValue, in runtime: borrowing JavaScriptRuntime) throws
    -> JavaScriptFunction
  {
    return try value.asFunction()
  }

  @JavaScriptActor
  @inlinable
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> JavaScriptFunction
  {
    return try value.asFunction(in: runtime)
  }

  @JavaScriptActor
  @inlinable
  public static func encode(_ value: consuming JavaScriptFunction, in runtime: borrowing JavaScriptRuntime) throws
    -> JavaScriptValue
  {
    return value.takeValue()
  }
}

extension JavaScriptFunction: JSIRepresentable {
  static func fromJSIValue(_ value: borrowing facebook.jsi.Value, in runtime: facebook.jsi.IRuntime)
    -> JavaScriptFunction
  {
    FatalError.unimplemented()
  }

  func toJSIValue(in runtime: facebook.jsi.IRuntime) -> facebook.jsi.Value {
    return asJSIValue()
  }
}
