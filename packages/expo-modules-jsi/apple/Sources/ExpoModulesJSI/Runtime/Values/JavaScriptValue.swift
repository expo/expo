internal import ExpoModulesJSI_Cxx
import Foundation
internal import jsi

/// Represents any JS value (undefined, null, boolean, number, bigint, symbol, string, or object).
///
/// Like the other value wrappers (`JavaScriptObject`, `JavaScriptFunction`, ...), this is a non-copyable
/// struct that owns its `jsi::Value`: creating one costs no heap allocation, and moving it is a copy of
/// a few words. It cannot be duplicated implicitly; `copy()` asks the engine to clone the handle. To
/// capture a value in an escaping closure, send it to another isolation context, or store it in a
/// container that takes copyable elements only, promote it to a `JavaScriptValue.Ref`.
public struct JavaScriptValue: JavaScriptType, Sendable, ~Copyable {
  /// Handle to the runtime the value belongs to. `nil` only for runtime-free values (undefined, null,
  /// booleans and numbers).
  internal let runtimeHandle: JavaScriptRuntimeHandle?
  /// Mutable so that ``write(_:to:)`` can move the engine value out of a consumed value.
  internal var pointee: facebook.jsi.Value

  /// The runtime the value belongs to, or `nil` if it has been deallocated or the value is runtime-free.
  /// Prefer ``jsiRuntime`` on hot paths: it costs no reference counting.
  internal var runtime: JavaScriptRuntime? {
    return runtimeHandle?.runtime
  }

  /// The engine runtime the value belongs to, or `nil` if the runtime has been deallocated or the value
  /// is runtime-free.
  internal var jsiRuntime: facebook.jsi.IRuntime? {
    return runtimeHandle?.pointee
  }

  /// Takes ownership of the given JSI value, which belongs to the runtime behind `runtimeHandle`.
  internal init(_ runtimeHandle: JavaScriptRuntimeHandle, _ pointee: consuming facebook.jsi.Value) {
    self.runtimeHandle = runtimeHandle
    self.pointee = pointee
  }

  /// Takes ownership of the given runtime-free JSI value (undefined, null, a boolean or a number).
  internal init(_ pointee: consuming facebook.jsi.Value) {
    self.runtimeHandle = nil
    self.pointee = pointee
  }

  /// Takes ownership of the given JSI value.
  internal init(_ runtime: borrowing JavaScriptRuntime, _ pointee: consuming facebook.jsi.Value) {
    self.runtimeHandle = runtime.handle
    self.pointee = pointee
  }

  /// Copies the given JSI value, which asks the engine to clone the handle for pointer values.
  /// The `copying:` label keeps this initializer from being picked for temporaries: with a plain
  /// second argument, a non-optional runtime used to win overload resolution over the consuming
  /// initializer above, cloning every freshly returned value instead of taking it over.
  internal init(_ runtime: borrowing JavaScriptRuntime, copying pointee: borrowing facebook.jsi.Value) {
    self.runtimeHandle = runtime.handle
    self.pointee = expo.copyValue(runtime.pointee, pointee)
  }

  /// Creates a boolean JS value.
  public init(_ runtime: borrowing JavaScriptRuntime, _ bool: Bool) {
    self.runtimeHandle = runtime.handle
    self.pointee = facebook.jsi.Value(bool)
  }

  /// Creates a string JS value.
  public init(_ runtime: borrowing JavaScriptRuntime, _ string: String) {
    self.runtimeHandle = runtime.handle
    self.pointee = string.toJSIValue(in: runtime.pointee)
  }

  /// Creates a BigInt JS value from an Int64.
  public init(_ runtime: borrowing JavaScriptRuntime, bigInt: Int64) {
    self.runtimeHandle = runtime.handle
    self.pointee = facebook.jsi.Value(runtime.pointee, facebook.jsi.BigInt.fromInt64(runtime.pointee, bigInt))
  }

  /// Creates a BigInt JS value from a UInt64.
  public init(_ runtime: borrowing JavaScriptRuntime, bigInt: UInt64) {
    self.runtimeHandle = runtime.handle
    self.pointee = facebook.jsi.Value(runtime.pointee, facebook.jsi.BigInt.fromUint64(runtime.pointee, bigInt))
  }

  /// Creates a JS value from a JS representable.
  public init(_ runtime: borrowing JavaScriptRuntime, _ value: JavaScriptRepresentable) {
    self.runtimeHandle = runtime.handle
    self.pointee = value.toJavaScriptValue(in: runtime).toJSIValue(in: runtime.pointee)
  }

  /// Creates a JS value from a JSI representable.
  internal init(_ runtime: borrowing JavaScriptRuntime, _ value: JSIRepresentable) {
    self.runtimeHandle = runtime.handle
    self.pointee = value.toJSIValue(in: runtime.pointee)
  }

  /// Whether the value belongs to the given runtime, the runtime that created it. A value created without a runtime,
  /// for example with ``number(_:)`` or ``undefined()``, belongs to every runtime, because every runtime can use it.
  /// Use a value only with a runtime it belongs to, on the thread of that runtime.
  public func belongs(to runtime: borrowing JavaScriptRuntime) -> Bool {
    return runtimeHandle == nil || runtimeHandle === runtime.handle
  }

  /// Whether this value owns a JSI engine handle (`object`, `string`, `bigint`, or `symbol`) that
  /// must be destroyed before its runtime is torn down.
  @inline(__always)
  internal var hasEngineHandle: Bool {
    return !pointee.isUndefined() && !pointee.isNull() && !pointee.isBool() && !pointee.isNumber()
  }

  /// Copies the value.
  public func copy() -> JavaScriptValue {
    if let runtimeHandle, let jsiRuntime = runtimeHandle.pointee {
      assert(runtime?.isOnOwningThread() ?? true, "A JavaScript value was copied off its runtime's JavaScript thread")
      return JavaScriptValue(runtimeHandle, facebook.jsi.Value(jsiRuntime, pointee))
    }
    // Some simple value kinds do not require the runtime.
    switch kind {
    case .undefined:
      return .undefined()
    case .null:
      return .null()
    case .bool:
      return .init(facebook.jsi.Value(getBool()))
    case .number:
      return .init(facebook.jsi.Value(getDouble()))
    default:
      FatalError.runtimeLost()
    }
  }

  /// Provides scoped access to a raw pointer to the underlying `facebook.jsi.Value`.
  /// The pointer is valid only for the duration of the closure and must not be stored or escaped.
  public func withUnsafePointee<R>(_ body: (UnsafeRawPointer) throws -> R) rethrows -> R {
    // Using `withUnsafePointer(to:)` crashes the SIL optimizer in release builds
    // due to a Swift compiler bug with C++ interop value types.
    return try withUnsafeBytes(of: pointee) { bytes in
      // Force-unwrap is safe — baseAddress is only nil for zero-length buffers,
      // which can't happen since facebook.jsi.Value has a non-zero size.
      return try body(bytes.baseAddress!)
    }
  }

  /// Calls `body` with a `JavaScriptBorrowedValue` that borrows this value's `jsi::Value`, without
  /// copying it. The borrowed value is valid only for the duration of the closure and must not be
  /// stored or escaped.
  ///
  /// `runtime` must be the runtime the value belongs to. It is passed in because a runtime-free value
  /// (undefined, null, a boolean or a number) doesn't hold one.
  ///
  /// Inlinable, so the closure and `R` specialize in the caller; only `makeBorrowedValue(in:)` is a
  /// call into this module.
  @inlinable
  public func withBorrowedValue<R: ~Copyable>(
    in runtime: borrowing JavaScriptRuntime,
    _ body: (borrowing JavaScriptBorrowedValue) throws -> R
  ) rethrows -> R {
    let borrowedValue = makeBorrowedValue(in: runtime)
    // The borrowed value points into `self`, so `self` must outlive `body`.
    defer { withExtendedLifetime(self) {} }
    return try body(borrowedValue)
  }

  /// A `JavaScriptBorrowedValue` pointing at the stored `jsi::Value`. It stays valid while `self` is
  /// alive: the value is a stored property of this instance, so its address doesn't change, and
  /// `withUnsafeBytes(of:)` yields that address because a `jsi::Value` can't be copied. Not inlinable,
  /// since it touches the JSI types; `withBorrowedValue(in:_:)` is the only caller.
  @usableFromInline
  internal func makeBorrowedValue(in runtime: borrowing JavaScriptRuntime) -> JavaScriptBorrowedValue {
    let pointer = withUnsafeBytes(of: pointee) { bytes in
      // `withUnsafeBytes(of:)` rather than `withUnsafePointer(to:)`, for the same SIL optimizer crash
      // `withUnsafePointee(_:)` avoids.
      guard let baseAddress = bytes.baseAddress else {
        preconditionFailure(
          "withUnsafeBytes(of:) gave an empty buffer for a jsi::Value, which can't happen for a non-zero-sized type"
        )
      }
      return baseAddress.assumingMemoryBound(to: facebook.jsi.Value.self)
    }
    return JavaScriptBorrowedValue(runtime.pointee, pointer)
  }

  // MARK: - Type checks

  @usableFromInline
  internal func isNullOrUndefined() -> Bool {
    return pointee.isNull() || pointee.isUndefined()
  }

  @usableFromInline
  internal func numberIfPresent() -> Double? {
    return pointee.isNumber() ? pointee.getNumber() : nil
  }

  public func isUndefined() -> Bool {
    return pointee.isUndefined()
  }

  public func isNull() -> Bool {
    return pointee.isNull()
  }

  public func isBool() -> Bool {
    return pointee.isBool()
  }

  public func isNumber() -> Bool {
    return pointee.isNumber()
  }

  public func isString() -> Bool {
    return pointee.isString()
  }

  public func isSymbol() -> Bool {
    return pointee.isSymbol()
  }

  public func isBigInt() -> Bool {
    return pointee.isBigInt()
  }

  public func isObject() -> Bool {
    return pointee.isObject()
  }

  public func isArray() -> Bool {
    // A value without a runtime is a primitive, so it can't be an array.
    guard pointee.isObject() else {
      return false
    }
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return pointee.withBorrowedObject { $0.isArray(jsiRuntime) }
  }

  public func isFunction() -> Bool {
    // A value without a runtime is a primitive, so it can't be a function.
    guard pointee.isObject() else {
      return false
    }
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return pointee.withBorrowedObject { $0.isFunction(jsiRuntime) }
  }

  /// Whether the value is a thenable: an object with a callable `then`, such as a promise. A value whose
  /// `then` getter throws is not a thenable.
  @JavaScriptActor
  public func isThenable() -> Bool {
    // A value without a runtime is a primitive, so it can't be a thenable.
    guard pointee.isObject() else {
      return false
    }
    guard let runtime = runtimeHandle?.unretainedRuntime else {
      FatalError.runtimeLost()
    }
    return runtime._withUnsafeGuaranteedRef { runtime in
      let jsiRuntime = runtime.pointee
      let commonValues = runtime.commonValues
      var then = facebook.jsi.Value.undefined()
      // `then` is read from the borrowed object, without a clone of its handle.
      let succeeded = pointee.withBorrowedObject {
        expo.getFunctionProperty(jsiRuntime, $0, commonValues.thenPropName.pointee, &then)
      }
      guard succeeded else {
        discardCppError()
        return false
      }
      return !then.isUndefined()
    }
  }

  public func isTypedArray() -> Bool {
    // A value without a runtime is a primitive, so it can't be a typed array.
    guard pointee.isObject() else {
      return false
    }
    if expo.hasNativeTypedArraySupport() {
      guard let jsiRuntime else {
        FatalError.runtimeLost()
      }
      return expo.isTypedArrayValue(jsiRuntime, pointee)
    }
    guard let runtime = runtimeHandle?.unretainedRuntime else {
      FatalError.runtimeLost()
    }
    return runtime._withUnsafeGuaranteedRef { runtime in
      JavaScriptTypedArray.isTypedArrayFallback(pointee.getObject(runtime.pointee), in: runtime)
    }
  }

  /// Checks whether the value is an `ArrayBuffer`.
  public func isArrayBuffer() -> Bool {
    // A value without a runtime is a primitive, so it can't be an `ArrayBuffer`.
    guard pointee.isObject() else {
      return false
    }
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return pointee.withBorrowedObject { $0.isArrayBuffer(jsiRuntime) }
  }

  /// Checks whether the value is an instance of a global class of the given name.
  /// For example `value.is("Promise")` checks whether the value is a promise.
  @JavaScriptActor
  public func `is`(_ typeName: String) -> Bool {
    guard let runtime else {
      FatalError.runtimeLost()
    }
    // A primitive can't be an instance of anything, so bail out before touching globals — this keeps
    // the predicate side-effect free for non-objects (e.g. it won't trigger a replaced constructor's getter).
    guard isObject() else {
      return false
    }

    // Since the type names are limited to global constructors (Promise, Error, Array, etc.),
    // caching them to avoid creating new prop names on each call makes a lot of sense.
    let propName = JavaScriptPropNameID.cached(runtime, typeName)

    // A missing or non-callable global constructor means the value can't be its instance, so swallow
    // the lookup error and report `false` rather than propagating it out of this predicate.
    guard let constructor = try? runtime.global().getPropertyAsFunction(propName) else {
      return false
    }
    return getObject().instanceOf(constructor)
  }

  // MARK: - Asserting conversions ("get functions")

  @available(*, deprecated, message: "Use typed accessors (getBool, getInt, getString, getObject, getArray) instead")
  public func getAny() -> Any {
    if isUndefined() || isNull() {
      return NSNull()
    }
    if isBool() {
      return getBool()
    }
    if isNumber() {
      return getDouble()
    }
    if isString() {
      return getString()
    }
    if let object = isObject() ? getObject() : nil {
      if let array = object.isArray() ? object.getArray() : nil {
        let size = array.length
        var result = [Any]()

        result.reserveCapacity(size)

        for index in 0..<size {
          result.append((try? array.getValue(at: index).getAny()) as Any)
        }
        return result
      }
      if object.isFunction() {
        // Don't trap, callers convert speculatively under `try?`, which can't catch a `fatalError`.
        return NSNull()
      }
      var result = [String: Any]()

      for propertyName in object.getPropertyNames() {
        let property = object.getProperty(propertyName)
        // Undefined property values are dropped so the resulting dictionary only
        // carries keys that were actually assigned a value on the JS side.
        if !property.isUndefined() {
          result[propertyName] = property.getAny()
        }
      }
      return result
    }
    // Unrepresentable kind (e.g. symbol). Don't trap, for the same reason as above.
    return NSNull()
  }

  /// Returns the value as a boolean, or asserts if not a boolean.
  public func getBool() -> Bool {
    assert(isBool(), "Value is not a boolean")
    return pointee.getBool()
  }

  /// Returns the value as an integer, or asserts if not a number.
  public func getInt() -> Int {
    assert(isNumber(), "Value is not a number")
    return Int(pointee.getNumber())
  }

  /// Returns the value as a double, or asserts if not a number.
  public func getDouble() -> Double {
    assert(isNumber(), "Value is not a number")
    return pointee.getNumber()
  }

  /// Returns the value as a string, or asserts if not a string.
  public func getString() -> String {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    assert(isString(), "Value is not a string")
    return String(jsiStringValue: pointee, in: jsiRuntime)
  }

  /// Returns the value as a BigInt, or asserts if not a BigInt.
  public func getBigInt() -> JavaScriptBigInt {
    guard let runtimeHandle, let jsiRuntime = runtimeHandle.pointee else {
      FatalError.runtimeLost()
    }
    assert(isBigInt(), "Value is not a BigInt")
    return JavaScriptBigInt(runtimeHandle, pointee.getBigInt(jsiRuntime))
  }

  /// Returns the value as a symbol, or asserts if not a symbol.
  public func getSymbol() -> JavaScriptSymbol {
    guard let runtimeHandle, let jsiRuntime = runtimeHandle.pointee else {
      FatalError.runtimeLost()
    }
    assert(isSymbol(), "Value is not a symbol")
    return JavaScriptSymbol(runtimeHandle, pointee.getSymbol(jsiRuntime))
  }

  /// Returns the value as an object, or asserts if not an object.
  public func getObject() -> JavaScriptObject {
    guard let runtimeHandle, let jsiRuntime = runtimeHandle.pointee else {
      FatalError.runtimeLost()
    }
    assert(isObject(), "Value is not an object")
    assert(runtime?.isOnOwningThread() ?? true, "A JavaScript value was copied off its runtime's JavaScript thread")
    return JavaScriptObject(runtimeHandle, pointee.getObject(jsiRuntime))
  }

  /// Returns the value as an array, or asserts if not an array.
  public func getArray() -> JavaScriptArray {
    guard let runtimeHandle, let jsiRuntime = runtimeHandle.pointee else {
      FatalError.runtimeLost()
    }
    assert(isArray(), "Value is not an array")
    assert(runtime?.isOnOwningThread() ?? true, "A JavaScript value was copied off its runtime's JavaScript thread")
    return JavaScriptArray(runtimeHandle, expo.arrayFromValue(jsiRuntime, pointee))
  }

  /// Returns the value as a function, or asserts if not a function.
  public func getFunction() -> JavaScriptFunction {
    guard let runtimeHandle, let jsiRuntime = runtimeHandle.pointee else {
      FatalError.runtimeLost()
    }
    assert(isFunction(), "Value is not a function")
    assert(runtime?.isOnOwningThread() ?? true, "A JavaScript value was copied off its runtime's JavaScript thread")
    return JavaScriptFunction(runtimeHandle, expo.functionFromValue(jsiRuntime, pointee))
  }

  /// Returns the value as a typed array, or asserts if it is not a typed array.
  @JavaScriptActor
  public func getTypedArray() -> JavaScriptTypedArray {
    guard let runtime else {
      FatalError.runtimeLost()
    }
    assert(isTypedArray(), "Value is not a typed array")
    return JavaScriptTypedArray(runtime, pointee.getObject(runtime.pointee))
  }

  /// Returns the value as an array buffer, or asserts if it is not an array buffer.
  public func getArrayBuffer() -> JavaScriptArrayBuffer {
    guard let runtimeHandle, let jsiRuntime = runtimeHandle.pointee else {
      FatalError.runtimeLost()
    }
    assert(isArrayBuffer(), "Value is not an array buffer")
    assert(runtime?.isOnOwningThread() ?? true, "A JavaScript value was copied off its runtime's JavaScript thread")
    return JavaScriptArrayBuffer(runtimeHandle, expo.arrayBufferFromValue(jsiRuntime, pointee))
  }

  /// Returns the value as a promise, or asserts if it is not a promise.
  @JavaScriptActor
  public func getPromise() throws -> JavaScriptPromise {
    guard let runtime else {
      FatalError.runtimeLost()
    }
    assert(self.is("Promise"), "Value is not a promise")
    return try JavaScriptPromise(runtime, getObject())
  }

  // MARK: - Throwing conversions ("as functions")

  @JavaScriptActor
  public func asBool() throws(TypeError) -> Bool {
    guard isBool() else {
      throw TypeError(type: Bool.self)
    }
    return getBool()
  }

  @JavaScriptActor
  public func asInt() throws(TypeError) -> Int {
    guard isNumber() else {
      throw TypeError(type: Int.self)
    }
    return getInt()
  }

  @JavaScriptActor
  public func asDouble() throws(TypeError) -> Double {
    guard isNumber() else {
      throw TypeError(type: Double.self)
    }
    return getDouble()
  }

  @JavaScriptActor
  public func asString() throws(TypeError) -> String {
    guard isString() else {
      throw TypeError(type: String.self)
    }
    return getString()
  }

  @JavaScriptActor
  public func asBigInt() throws(TypeError) -> JavaScriptBigInt {
    guard isBigInt() else {
      throw TypeError(type: JavaScriptBigInt.self)
    }
    return getBigInt()
  }

  @JavaScriptActor
  public func asSymbol() throws(TypeError) -> JavaScriptSymbol {
    guard isSymbol() else {
      throw TypeError(type: JavaScriptSymbol.self)
    }
    return getSymbol()
  }

  @JavaScriptActor
  public func asObject() throws(TypeError) -> JavaScriptObject {
    guard isObject() else {
      throw TypeError(type: JavaScriptObject.self)
    }
    return getObject()
  }

  @JavaScriptActor
  public func asArray() throws(TypeError) -> JavaScriptArray {
    guard isArray() else {
      throw TypeError(type: JavaScriptArray.self)
    }
    return getArray()
  }

  @JavaScriptActor
  public func asFunction() throws(TypeError) -> JavaScriptFunction {
    guard isFunction() else {
      throw TypeError(type: JavaScriptFunction.self)
    }
    return getFunction()
  }

  @JavaScriptActor
  public func asTypedArray() throws(TypeError) -> JavaScriptTypedArray {
    guard isTypedArray() else {
      throw TypeError(type: JavaScriptTypedArray.self)
    }
    return getTypedArray()
  }

  @JavaScriptActor
  public func asPromise() throws -> JavaScriptPromise {
    guard self.is("Promise") else {
      throw TypeError(type: JavaScriptPromise.self)
    }
    return try getPromise()
  }

  /// Returns the value as a `JavaScriptArrayBuffer`.
  /// Throws `TypeError` if the value is not an object or not an `ArrayBuffer`.
  @JavaScriptActor
  public func asArrayBuffer() throws(TypeError) -> JavaScriptArrayBuffer {
    guard isArrayBuffer() else {
      throw TypeError(type: JavaScriptArrayBuffer.self)
    }
    return getArrayBuffer()
  }

  // MARK: - Serializing

  /// Returns a string representing the value. Same as calling `toString()` in JS.
  public func toString() -> String {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return String(jsiString: pointee.toString(jsiRuntime), in: jsiRuntime)
  }

  /// Converts the JavaScript value to a JSON string representation.
  ///
  /// This method is equivalent to calling `JSON.stringify()` in JavaScript with this value
  /// as the first argument. It serializes the value into a JSON-formatted string, with
  /// optional control over the serialization process through the replacer and space parameters.
  ///
  /// - Parameters:
  ///   - replacer: An optional function or array that alters the behavior of the stringification process.
  ///     - If a function: Called for each property, receiving the key and value as arguments.
  ///     - If an array: Only properties whose names are in the array will be included in the result.
  ///     - If `nil`: All properties are included.
  ///   - space: An optional string or number that controls the indentation and spacing in the output.
  ///     - If a number: Indicates the number of spaces to use for indentation (clamped to 10).
  ///     - If a string: Used as the indentation string (truncated to 10 characters).
  ///     - If `nil`: No whitespace is added, resulting in compact output.
  ///
  /// - Returns: A JSON string representation of the value, or `nil` if the value cannot be
  ///   serialized (e.g., functions, symbols, or undefined values in object properties).
  ///
  /// - Throws: An error if the serialization fails (e.g., circular references, or if a
  ///   replacer function throws an error).
  ///
  /// ## Examples
  /// ```swift
  /// let runtime = JavaScriptRuntime()
  ///
  /// // Simple value
  /// let number = JavaScriptValue(runtime, 42)
  /// try number.jsonStringify() // "42"
  ///
  /// // Object with pretty printing
  /// let obj = runtime.eval("({ name: 'Alice', age: 30 })")
  /// try obj.jsonStringify(space: JavaScriptValue(runtime, 2))
  /// // Returns:
  /// // {
  /// //   "name": "Alice",
  /// //   "age": 30
  /// // }
  ///
  /// // Using a replacer to filter properties
  /// let replacer = runtime.eval("['name']") // Only include 'name' property
  /// try obj.jsonStringify(replacer: replacer) // {"name":"Alice"}
  ///
  /// // Undefined returns nil
  /// let undefined = JavaScriptValue.undefined()
  /// try undefined.jsonStringify() // nil
  /// ```
  ///
  /// - Note: For simple values (undefined, null, boolean, number) that don't have an associated
  ///   runtime, this method can still produce a JSON representation without invoking JavaScript's
  ///   `JSON.stringify()`.
  ///
  /// - SeeAlso: [MDN: JSON.stringify()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify)
  public func jsonStringify(replacer: consuming JavaScriptValue? = nil, space: consuming JavaScriptValue? = nil) throws
    -> String?
  {
    guard let runtime else {
      // Some types do not need the runtime. Handle them before crashing due to missing runtime.
      switch kind {
      case .undefined:
        return nil
      case .null:
        return "null"
      case .bool:
        return getBool() ? "true" : "false"
      case .number:
        return String(getDouble())
      default:
        FatalError.runtimeLost()
      }
    }
    let stringify = try runtime.global().getPropertyAsObject("JSON").getPropertyAsFunction("stringify")
    let value: JavaScriptValue
    if replacer == nil && space == nil {
      value = try stringify.call(argument: self)
    } else {
      var arguments = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 3)
      arguments = arguments.set(value: self, atIndex: 0)
      arguments = arguments.set(value: replacer ?? .undefined(), atIndex: 1)
      arguments = arguments.set(value: space ?? .undefined(), atIndex: 2)
      value = try stringify.call(arguments: arguments)
    }
    return value.isString() ? value.getString() : nil
  }

  /// Parses UTF-8 encoded JSON bytes in the JavaScript runtime and returns the resulting value.
  ///
  /// Uses JSI's UTF-8 JSON parser (`jsi::Value::createFromJsonUtf8`). When implemented natively by
  /// the engine (such as Hermes), this avoids an intermediate JavaScript string allocation and
  /// bypasses `globalThis.JSON.parse`.
  ///
  /// - Throws: A ``JavaScriptError`` (typically `SyntaxError`) if `data` is not valid JSON.
  @JavaScriptActor
  public static func fromJSON(_ data: Data, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    assert(
      runtime.isOnOwningThread(),
      "A JavaScript value was parsed from JSON off its runtime's JavaScript thread"
    )
    let runtimeHandle = runtime.handle
    let jsiRuntime = runtime.pointee
    var result = JavaScriptValue.undefined()
    try data.withUnsafeBytes { bytes in
      let jsiValue = try capturingCppErrors(in: runtimeHandle) {
        return expo.createValueFromJsonUtf8(jsiRuntime, bytes.baseAddress, bytes.count)
      }
      result = JavaScriptValue(runtimeHandle, jsiValue)
    }
    return result
  }

  /// Parses a JSON string directly in the JavaScript runtime and returns the resulting value.
  ///
  /// - Throws: A ``JavaScriptError`` (typically `SyntaxError`) if `string` is not valid JSON.
  @JavaScriptActor
  public static func fromJSON(_ string: String, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    assert(
      runtime.isOnOwningThread(),
      "A JavaScript value was parsed from JSON off its runtime's JavaScript thread"
    )
    let runtimeHandle = runtime.handle
    let jsiRuntime = runtime.pointee
    var copy = string
    var result = JavaScriptValue.undefined()
    try copy.withUTF8 { bytes in
      let jsiValue = try capturingCppErrors(in: runtimeHandle) {
        return expo.createValueFromJsonUtf8(jsiRuntime, bytes.baseAddress, bytes.count)
      }
      result = JavaScriptValue(runtimeHandle, jsiValue)
    }
    return result
  }

  // MARK: - JavaScriptType

  public func asValue() -> JavaScriptValue {
    // We need to copy the value as `self` would be borrowed
    return copy()
  }

  /// Writes `value` into a host callback's result slot. The value is consumed, so its engine value is
  /// moved out instead of cloned. A value without a runtime (undefined, null, a boolean or a number)
  /// is emplaced with the engine's inline constructors, so the common results skip the out-of-line
  /// `jsi::Value` move and destroy. The slot must hold a value with nothing to release (see
  /// `emplaceUndefined`).
  internal static func write(_ value: consuming JavaScriptValue, to slot: UnsafeMutablePointer<facebook.jsi.Value>) {
    if value.runtimeHandle != nil {
      expo.emplaceMovedValue(slot, &value.pointee)
    } else if value.pointee.isUndefined() {
      expo.emplaceUndefined(slot)
    } else if value.pointee.isNumber() {
      expo.emplaceNumber(slot, value.pointee.getNumber())
    } else if value.pointee.isBool() {
      expo.emplaceBool(slot, value.pointee.getBool())
    } else if value.pointee.isNull() {
      expo.emplaceNull(slot)
    } else {
      FatalError.runtimeLost()
    }
  }

  internal func asJSIValue() -> facebook.jsi.Value {
    if let jsiRuntime {
      assert(runtime?.isOnOwningThread() ?? true, "A JavaScript value was copied off its runtime's JavaScript thread")
      return facebook.jsi.Value(jsiRuntime, pointee)
    }
    // Some simple value kinds do not require the runtime.
    switch kind {
    case .undefined:
      return facebook.jsi.Value.undefined()
    case .null:
      return facebook.jsi.Value.null()
    case .bool:
      return facebook.jsi.Value(getBool())
    case .number:
      return facebook.jsi.Value(getDouble())
    default:
      FatalError.runtimeLost()
    }
  }

  // MARK: - Kind

  public enum Kind: String {
    case undefined
    case null
    case bool
    case number
    case bigint
    case symbol
    case string
    case function
    case object
  }

  public var kind: Kind {
    // TODO: Make it a stored property, but computed on demand.
    // This feels like a better way to check value's type.
    switch true {
    case isUndefined():
      return .undefined
    case isNull():
      return .null
    case isBool():
      return .bool
    case isNumber():
      return .number
    case isBigInt():
      return .bigint
    case isSymbol():
      return .symbol
    case isString():
      return .string
    case isFunction():
      return .function
    default:
      return .object
    }
  }

  // MARK: - Equality

  // The type does not conform to `Equatable`: that protocol requires `Copyable`, and the value is
  // non-copyable. The operators below provide the same syntax on borrowed operands.

  /// Tests whether two values are strictly equal, according to https://262.ecma-international.org/11.0/#sec-strict-equality-comparison
  public func isEqual(to another: borrowing JavaScriptValue) -> Bool {
    if let jsiRuntime = jsiRuntime ?? another.jsiRuntime {
      return facebook.jsi.Value.strictEquals(jsiRuntime, pointee, another.pointee)
    }
    // Some types don't have to be tied to any runtime. Since `strictEquals` needs a runtime, we need to handle this case ourselves.
    let thisKind = kind
    if thisKind != another.kind {
      return false
    }
    switch thisKind {
    case .undefined, .null:
      return true
    case .number:
      return getDouble() == another.getDouble()
    case .bool:
      return getBool() == another.getBool()
    default:
      return false
    }
  }

  /// Same as `isEqual(to:)`.
  public static func == (lhs: borrowing JavaScriptValue, rhs: borrowing JavaScriptValue) -> Bool {
    return lhs.isEqual(to: rhs)
  }

  /// Negates the result of `isEqual(to:)`.
  public static func != (lhs: borrowing JavaScriptValue, rhs: borrowing JavaScriptValue) -> Bool {
    return !lhs.isEqual(to: rhs)
  }

  // MARK: - Runtime-free initializers

  // The runtime-free kinds are plain initializations with a trivial `jsi::Value` and no runtime
  // handle: no allocation, no reference counting, usable from any isolation context.
  //
  // They are functions, like `true()`, `false()` and `number(_:)`, rather than static properties: a
  // client module compiled against the resilient library cannot take ownership of a non-copyable value
  // read from a static property or a subscript (Swift 6.4 reports "'unknown' is borrowed and cannot be
  // consumed"), and `return .undefined()` is the most common statement in host functions.

  /// This is a lightweight way to create an undefined value that can be used in contexts
  /// where a runtime is not available or needed. The resulting value can be passed to
  /// JavaScript functions or used in comparisons.
  public static func undefined() -> JavaScriptValue {
    return JavaScriptValue(facebook.jsi.Value.undefined())
  }

  /// This is a lightweight way to create a null value that can be used in contexts
  /// where a runtime is not available or needed. The resulting value represents
  /// JavaScript's `null`, which is distinct from `undefined`.
  public static func null() -> JavaScriptValue {
    return JavaScriptValue(facebook.jsi.Value.null())
  }

  /// This is a lightweight way to create a boolean true value that can be used in contexts
  /// where a runtime is not available or needed.
  public static func `true`() -> JavaScriptValue {
    return JavaScriptValue(facebook.jsi.Value(true))
  }

  /// This is a lightweight way to create a boolean false value that can be used in contexts
  /// where a runtime is not available or needed.
  public static func `false`() -> JavaScriptValue {
    return JavaScriptValue(facebook.jsi.Value(false))
  }

  /// This is a lightweight way to create a numeric value that can be used in contexts
  /// where a runtime is not available or needed. JavaScript numbers are represented
  /// as double-precision floating-point values following the IEEE 754 standard.
  public static func number(_ number: Double) -> JavaScriptValue {
    return JavaScriptValue(facebook.jsi.Value(number))
  }

  public static func representing(value: JavaScriptRepresentable, in runtime: JavaScriptRuntime) -> JavaScriptValue {
    return value.toJavaScriptValue(in: runtime)
  }

  @available(*, deprecated, renamed: "representing(value:in:)")
  public static func from(_ value: Any, runtime: JavaScriptRuntime) -> JavaScriptValue {
    if let value = value as? JavaScriptRepresentable {
      return value.toJavaScriptValue(in: runtime)
    }
    return .undefined()
  }
}

extension JavaScriptValue: JavaScriptRepresentable {
  public static func fromJavaScriptValue(_ value: borrowing JavaScriptValue) -> JavaScriptValue {
    return value.copy()
  }

  public func toJavaScriptValue(in runtime: JavaScriptRuntime) -> JavaScriptValue {
    // `self` is borrowed, so we need to do a copy here
    return self.copy()
  }
}

extension JavaScriptValue: JSIRepresentable {
  static func fromJSIValue(_ value: borrowing facebook.jsi.Value, in runtime: facebook.jsi.IRuntime) -> JavaScriptValue
  {
    FatalError.unimplemented()
  }

  func toJSIValue(in runtime: facebook.jsi.IRuntime) -> facebook.jsi.Value {
    assert(
      self.runtime?.isOnOwningThread() ?? true,
      "A JavaScript value was copied off its runtime's JavaScript thread"
    )
    return facebook.jsi.Value(runtime, pointee)
  }
}

// MARK: - Errors

extension JavaScriptValue {
  // `@frozen` so client modules, which call the typed-throwing `as…()` conversions, know its size instead
  // of asking the type's metadata accessor for it before each call.
  @frozen
  public struct TypeError: Error, CustomStringConvertible {
    @usableFromInline
    let type: any ~Copyable.Type
    /// A specific explanation that replaces the generic message, when the failure needs one.
    @usableFromInline
    var reason: String? = nil
    /// Where inside the converted value the failure happened, such as `.user.tags[1]`. Empty when it's
    /// the value itself.
    @usableFromInline
    var path: String = ""

    public var description: String {
      let message = "TypeError: \(reason ?? "Value cannot be represented as \(type)")"
      guard !path.isEmpty else {
        return message
      }
      return "\(message) (path: \(path.hasPrefix(".") ? path.dropFirst() : Substring(path)))"
    }
  }
}
