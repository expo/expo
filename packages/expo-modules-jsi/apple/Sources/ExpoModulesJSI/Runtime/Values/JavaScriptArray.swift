internal import ExpoModulesJSI_Cxx
internal import jsi

/// A Swift representation of a JavaScript array. `JavaScriptArray` provides a bridge between JavaScript arrays
/// and Swift, allowing you to access and manipulate JavaScript array elements from Swift code. It maintains a reference
/// to the underlying JavaScript array and provides Swift-friendly APIs for common array operations.
public struct JavaScriptArray: JavaScriptType, ~Copyable {
  /// Handle to the runtime the array belongs to.
  internal let runtimeHandle: JavaScriptRuntimeHandle

  /// The runtime the array belongs to, or `nil` if it has been deallocated. Prefer ``jsiRuntime`` on
  /// hot paths: it costs no reference counting.
  internal var runtime: JavaScriptRuntime? {
    return runtimeHandle.runtime
  }

  /// The engine runtime the array belongs to, or `nil` if the runtime has been deallocated.
  internal var jsiRuntime: facebook.jsi.IRuntime? {
    return runtimeHandle.pointee
  }

  /// Whether the array belongs to the given runtime, the runtime that created it. Use it only with the runtime it
  /// belongs to, on the thread of that runtime.
  public func belongs(to runtime: borrowing JavaScriptRuntime) -> Bool {
    return runtimeHandle === runtime.handle
  }

  /// Mutable so that ``takeValue()`` can move the engine value out of a consumed array.
  internal var pointee: facebook.jsi.Array

  /// Creates a new JavaScript array with the specified length.
  ///
  /// This is the primary initializer for creating empty or pre-sized JavaScript arrays.
  /// If no length is provided, an empty array is created. When a length is specified,
  /// the array is created with that many elements, each initialized to `undefined`.
  ///
  /// - Parameters:
  ///   - runtime: The JavaScript runtime in which to create the array
  ///   - length: The initial length of the array. Defaults to 0 (empty array).
  ///
  /// ## Examples
  ///
  /// ```swift
  /// // Create an empty array
  /// let empty = JavaScriptArray(runtime)
  ///
  /// // Create an array with specific length (all elements are undefined)
  /// let sized = JavaScriptArray(runtime, length: 10)
  /// print(sized.length)  // 10
  /// print(sized[0])      // undefined
  /// ```
  ///
  /// - Note: This initializer creates a new JavaScript array object in the runtime's heap.
  ///   The array's length can be modified later using the `length` property.
  /// - SeeAlso: `init(_:items:)` for creating arrays with initial values
  public init(_ runtime: borrowing JavaScriptRuntime, length: Int = 0) {
    self.init(runtime, facebook.jsi.Array(runtime.pointee, length))
  }

  /// Creates a Swift wrapper around an existing JSI array object.
  ///
  /// This internal initializer is used to wrap a C++ JSI `Array` object with a Swift
  /// `JavaScriptArray` interface. It takes ownership of the provided JSI array using
  /// Swift's consuming parameter ownership, ensuring proper move semantics.
  ///
  /// - Parameters:
  ///   - runtime: The JavaScript runtime that owns the array
  ///   - pointee: The underlying JSI `Array` object to wrap (consumed)
  ///
  /// - Note: This initializer is internal and used by the library's implementation to
  ///   bridge between the C++ JSI layer and Swift. It should not be called directly
  ///   by library consumers.
  /// - Note: The `pointee` parameter uses consuming ownership, meaning the JSI array
  ///   object is moved into this structure and the caller's copy is invalidated.
  internal init(_ runtime: borrowing JavaScriptRuntime, _ pointee: consuming facebook.jsi.Array) {
    self.runtimeHandle = runtime.handle
    self.pointee = pointee
  }

  /// Creates an array from existing JSI array, which belongs to the runtime behind `runtimeHandle`.
  internal init(_ runtimeHandle: JavaScriptRuntimeHandle, _ pointee: consuming facebook.jsi.Array) {
    self.runtimeHandle = runtimeHandle
    self.pointee = pointee
  }

  /// Creates a new JavaScript array from variadic arguments of any types conforming to `JavaScriptEncodable`.
  ///
  /// This generic initializer uses Swift's parameter pack feature to accept a variable number of
  /// arguments of potentially different types, as long as each type conforms to `JavaScriptEncodable`.
  /// Each item is encoded with its `JavaScriptEncodable` conformance.
  ///
  /// - Parameters:
  ///   - runtime: The JavaScript runtime in which to create the array
  ///   - items: A variadic parameter pack of values conforming to `JavaScriptEncodable`
  /// - Throws: The error of an encode that fails.
  ///
  /// ## Examples
  ///
  /// ```swift
  /// // Mix different Swift types directly
  /// let array = try JavaScriptArray(runtime, items: 42, "hello", true, 3.14)
  ///
  /// // All same type works too
  /// let numbers = try JavaScriptArray(runtime, items: 1, 2, 3, 4, 5)
  /// ```
  ///
  /// - Note: Parameter packs accept copyable types only. To fill an array with non-copyable values, or
  ///   from a Swift collection of values, create it with `init(_:length:)` and set the elements.
  @inlinable
  @JavaScriptActor
  public init<each T: JavaScriptEncodable>(_ runtime: borrowing JavaScriptRuntime, items: repeat each T) throws {
    // Inlinable, so the encodes specialize for the item types in the caller's module.
    var count = 0
    for _ in repeat each items {
      count += 1
    }
    try self.init(runtime, count: count) { buffer, runtime in
      var index = 0
      for item in repeat each items {
        try buffer.emplace(item, at: index, in: runtime)
        index += 1
      }
    }
  }

  /// Creates an array of `count` elements, which the `emplacing` closure moves into a buffer on the stack, as in
  /// ``JavaScriptFunction/call(argumentCount:emplacing:)``. The elements then go into the array together, with one
  /// engine call on React Native 0.86 and later.
  @usableFromInline
  internal init(
    _ runtime: borrowing JavaScriptRuntime,
    count: Int,
    emplacing: @JavaScriptActor (borrowing JavaScriptValuesBuffer, borrowing JavaScriptRuntime) throws -> Void
  ) throws {
    guard count > 0 else {
      self.init(runtime, length: 0)
      return
    }
    let jsiRuntime = runtime.pointee
    let array = expo.createArrayForPushing(jsiRuntime, count)
    try withUnsafeTemporaryAllocation(of: facebook.jsi.Value.self, capacity: count) { storage in
      // The isolated closure below runs synchronously on this thread.
      nonisolated(unsafe) let values = storage.baseAddress!
      // The slots hold `undefined` first, so they stay valid to destroy when an encode throws.
      for index in 0..<count {
        expo.emplaceUndefined(values + index)
      }
      do {
        try JavaScriptActor.assumeIsolated {
          try emplacing(JavaScriptValuesBuffer(copy runtime, start: values, count: count), runtime)
        }
      } catch {
        expo.destroyValues(values, count)
        throw error
      }
      // `pushValues` destroys the values after it adds them to the array.
      expo.pushValues(jsiRuntime, array, 0, values, count)
    }
    self.init(runtime, array)
  }

  /// The length of the JavaScript array, equivalent to the `length` property in JavaScript.
  ///
  /// This property provides direct access to the array's length, which can be both read and
  /// modified. Changing the length affects the array size, matching JavaScript's behavior.
  ///
  /// ## Getting the Length
  ///
  /// Returns the current number of elements in the array:
  ///
  /// ```swift
  /// let array = try runtime.eval("[1, 2, 3]").getArray()
  /// print(array.length) // 3
  /// ```
  ///
  /// ## Setting the Length
  ///
  /// Modifying the length changes the array size:
  /// - **Increasing** the length adds `undefined` elements to fill the gap
  /// - **Decreasing** the length truncates the array, removing elements
  ///
  /// ```swift
  /// let array = try runtime.eval("[1, 2, 3, 4, 5]").getArray()
  ///
  /// // Truncate the array
  /// array.length = 3
  /// // Array is now [1, 2, 3]
  ///
  /// // Expand the array
  /// array.length = 5
  /// // Array is now [1, 2, 3, undefined, undefined]
  /// ```
  ///
  /// - Note: This property directly modifies the JavaScript array's `length` property,
  ///   providing the same semantics as `array.length = newValue` in JavaScript.
  public var length: Int {
    get {
      guard let jsiRuntime else {
        FatalError.runtimeLost()
      }
      return pointee.size(jsiRuntime)
    }
    nonmutating set(newLength) {
      guard let jsiRuntime else {
        FatalError.runtimeLost()
      }
      expo.setArrayLength(jsiRuntime, pointee, newLength)
    }
  }

  /// Retrieves the value at the specified index in the array.
  ///
  /// - Parameter index: The zero-based index of the element to retrieve
  /// - Returns: The `JavaScriptValue` at the specified index
  /// - Throws: `JavaScriptArray.Errors.indexOutOfRange` if the index is negative or
  ///   greater than or equal to the array's length
  public func getValue(at index: Int) throws -> JavaScriptValue {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    let length = self.length
    guard (0..<length).contains(index) else {
      throw Errors.indexOutOfRange(index: index, length: length)
    }
    return JavaScriptValue(runtimeHandle, pointee.getValueAtIndex(jsiRuntime, index))
  }

  /// Returns the value at the given index without bounds-checking. Used by the iteration
  /// helpers (`map`, `forEach`, `reduce`, `filter`, `enumerated`) which iterate
  /// `0..<length` and never produce an out-of-range index. Skipping the redundant bounds
  /// check avoids a call into the engine for the array's length on every element.
  internal func getValueUnchecked(at index: Int, in jsiRuntime: facebook.jsi.IRuntime) -> JavaScriptValue {
    return JavaScriptValue(runtimeHandle, pointee.getValueAtIndex(jsiRuntime, index))
  }

  /// Sets the value at the given index without bounds-checking or growing the array. The caller
  /// guarantees that `index` is below the length, for example when filling an array created with
  /// a known length.
  @usableFromInline
  internal func setValueUnchecked(_ value: borrowing JavaScriptValue, at index: Int) {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    expo.setValueAtIndex(jsiRuntime, pointee, index, value.pointee)
  }

  /// Sets the element at the specified index.
  ///
  /// - Parameters:
  ///   - value: The value to set, encoded with its `JavaScriptEncodable` conformance
  ///   - index: The zero-based index where the value should be set
  /// - Throws: `JavaScriptArray.Errors.indexOutOfRange` if the index is out of bounds, or the error of the encode
  @inlinable
  @JavaScriptActor
  public func set<T: JavaScriptEncodable & ~Copyable>(value: consuming T, at index: Int) throws {
    // Inlinable, so the encode specializes in the caller's module. The closure can't consume a captured
    // value, so the value moves out of an optional, as in `JavaScriptObject.setProperty(_:encoding:)`.
    var pending: T? = .some(value)
    try set(at: index) { slot, runtime in
      try T.encode(pending.take()!, into: slot, in: runtime)
    }
  }

  /// Sets the element at `index` to the value that `encode` writes into a temporary slot, so a number, a
  /// boolean or a string never becomes a ``JavaScriptValue``. See ``JavaScriptObject/setProperty(_:encodingWith:)``.
  ///
  /// - Throws: `JavaScriptArray.Errors.indexOutOfRange` if the index is out of bounds, or the error of `encode`
  @usableFromInline
  internal func set(
    at index: Int,
    encodingWith encode: @JavaScriptActor (borrowing JavaScriptValue.Slot, borrowing JavaScriptRuntime) throws -> Void
  ) throws {
    guard let jsiRuntime, let runtime = runtimeHandle.unretainedRuntime else {
      FatalError.runtimeLost()
    }
    let length = self.length
    guard (0..<length).contains(index) else {
      throw Errors.indexOutOfRange(index: index, length: length)
    }
    try withEncodedValue(encode, in: runtime) { value in
      expo.setValueAtIndex(jsiRuntime, pointee, index, value)
    }
  }

  /// Sets the element at the specified index to `value`. Unlike the generic overload, it borrows `value`, so the
  /// caller keeps it, and it is not isolated to `JavaScriptActor`.
  ///
  /// - Throws: `JavaScriptArray.Errors.indexOutOfRange` if the index is out of bounds
  public func set(value: borrowing JavaScriptValue, at index: Int) throws {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    let length = self.length
    guard (0..<length).contains(index) else {
      throw Errors.indexOutOfRange(index: index, length: length)
    }
    expo.setValueAtIndex(jsiRuntime, pointee, index, value.pointee)
  }

  /// Accesses array elements by numeric index with safe, non-throwing behavior.
  ///
  /// This subscript provides a convenient way to read and write array elements without
  /// explicit error handling. It mimics JavaScript's array behavior by automatically
  /// handling out-of-bounds access and dynamic resizing.
  ///
  /// - Parameter index: The zero-based index of the element to access or modify
  /// - Returns: The `JavaScriptValue` at the specified index, or `undefined` if the index
  ///   is out of range
  ///
  /// ## Getting Values
  ///
  /// Returns `undefined` if the index is out of bounds (no error thrown):
  ///
  /// ```swift
  /// let array = try runtime.eval("[1, 2, 3]").getArray()
  /// let value = array[1]           // JavaScriptValue(2)
  /// let outOfRange = array[10]     // JavaScriptValue.undefined()
  /// ```
  ///
  /// ## Setting Values
  ///
  /// Automatically expands the array if the index is beyond the current length:
  ///
  /// ```swift
  /// let array = try runtime.eval("[1, 2, 3]").getArray()
  /// array[1] = .number(99)         // Updates existing element
  /// array[10] = .string("hello")   // Expands array to size 11
  /// ```
  ///
  /// - Note: This subscript never throws. For strict bounds checking with errors,
  ///   use `getValue(at:)` and `set(value:at:)` instead.
  /// - Note: When setting an element beyond the current length, intermediate elements
  ///   are filled with `undefined`, matching JavaScript's behavior.
  public subscript(index: Int) -> JavaScriptValue {
    get {
      return (try? self.getValue(at: index)) ?? .undefined()
    }
    nonmutating set {
      guard let jsiRuntime else {
        FatalError.runtimeLost()
      }
      if index >= length {
        self.length = index + 1
      }
      expo.setValueAtIndex(jsiRuntime, pointee, index, newValue.pointee)
    }
  }

  /// Type-safe subscript for accessing and modifying array elements with automatic conversion.
  ///
  /// This subscript provides a convenient way to work with JavaScript array elements using
  /// Swift types that conform to `JavaScriptRepresentable`. It automatically converts between
  /// JavaScript values and Swift types.
  ///
  /// - Parameter index: The zero-based index of the element to access or modify
  /// - Returns: An optional value of type `T` if the element exists and can be converted,
  ///   or `nil` if the index is out of range or conversion fails
  ///
  /// ## Getting Values
  ///
  /// When reading, returns `nil` if:
  /// - The index is out of range
  /// - The JavaScript value cannot be converted to type `T`
  ///
  /// ```swift
  /// let array = try runtime.eval("[1, 2, 3]").getArray()
  /// let value: Int? = array[0]  // Returns 1
  /// let outOfRange: Int? = array[10]  // Returns nil
  /// ```
  ///
  /// ## Setting Values
  ///
  /// When writing:
  /// - Automatically resizes the array if the index is beyond the current length (JavaScript behavior)
  /// - Setting `nil` sets the element to `undefined`
  /// - Accepts any value conforming to `JavaScriptRepresentable`
  ///
  /// ```swift
  /// array[0] = 42              // Sets element to number
  /// array[5] = "hello"         // Resizes array and sets element
  /// array[1] = nil             // Sets element to undefined
  /// ```
  ///
  /// - Note: Unlike `getValue(at:)` and `set(value:at:)`, this subscript mimics JavaScript's
  ///   dynamic array behavior by automatically expanding the array when setting elements beyond
  ///   the current length.
  public subscript<T: JavaScriptRepresentable & ~Copyable>(index: Int) -> T? {
    get {
      return try? T.fromJavaScriptValue(self.getValue(at: index))
    }
    nonmutating set(newValue) {
      guard let runtime else {
        FatalError.runtimeLost()
      }
      if index >= length {
        self.length = index + 1
      }
      let jsiValue =
        if let newValue {
          newValue.toJavaScriptValue(in: runtime).toJSIValue(in: runtime.pointee)
        } else {
          facebook.jsi.Value.undefined()
        }
      expo.setValueAtIndex(runtime.pointee, pointee, index, jsiValue)
    }
  }

  /// Accesses properties of the array using string keys.
  ///
  /// Since JavaScript arrays are also objects, they can have named properties in addition
  /// to numeric indices. This subscript allows you to access and modify these properties.
  ///
  /// - Parameter key: The property name to access or modify
  /// - Returns: The value of the property as a `JavaScriptValue`
  ///
  /// ## Examples
  ///
  /// ```swift
  /// let array = try runtime.eval("[1, 2, 3]").getArray()
  ///
  /// // Access built-in properties
  /// let length = array["length"]  // JavaScriptValue(3)
  ///
  /// // Set custom properties
  /// array["customProperty"] = .string("custom value")
  ///
  /// // Access custom properties
  /// let custom = array["customProperty"]  // JavaScriptValue("custom value")
  /// ```
  ///
  /// - Note: This subscript accesses object properties, not array elements. To access
  ///   array elements by index, use the numeric subscript `array[0]` instead of `array["0"]`.
  public subscript(key: String) -> JavaScriptValue {
    get {
      guard let jsiRuntime else {
        FatalError.runtimeLost()
      }
      let jsiValue = expo.getProperty(jsiRuntime, pointee, key.toJSIPropNameID(in: jsiRuntime))
      return JavaScriptValue(runtimeHandle, jsiValue)
    }
    nonmutating set(newValue) {
      guard let jsiRuntime else {
        FatalError.runtimeLost()
      }
      let jsiValue = newValue.toJSIValue(in: jsiRuntime)
      expo.setProperty(jsiRuntime, pointee, key.toJSIPropNameID(in: jsiRuntime), jsiValue)
    }
  }

  /// Transforms each element in the JavaScript array using the provided closure. This method creates a new Swift array
  /// by calling the transform closure on each element of the JavaScript array.
  /// The closure receives a `JavaScriptValue` for each element and returns a transformed value.
  ///
  /// - Parameter transform: A closure that accepts a `JavaScriptValue` representing an element
  ///   from the array and returns a transformed value. The closure can throw an error, which
  ///   will be propagated to the caller.
  /// - Returns: A Swift array containing the transformed elements in the same order as
  ///   the original JavaScript array.
  /// - Throws: Any error thrown by the `transform` closure.
  /// - Note: This method uses Swift's standard `map` semantics and follows the `rethrows`
  ///   pattern, meaning it only throws if the transform closure throws.
  public func map<T>(_ transform: (_ value: borrowing JavaScriptValue) throws -> T) rethrows -> [T] {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    let count = self.length
    var result: [T] = []
    result.reserveCapacity(count)
    for index in 0..<count {
      let value = getValueUnchecked(at: index, in: jsiRuntime)
      result.append(try transform(value))
    }
    return result
  }

  /// Transforms each element like `map(_:)`, but lends each element to `transform` as a
  /// `JavaScriptBorrowedValue` instead of wrapping it in a new `JavaScriptValue`. An element is valid only
  /// for the duration of its `transform` call and must not be stored or escaped.
  @inlinable
  public func mapBorrowed<T>(_ transform: (borrowing JavaScriptBorrowedValue) throws -> T) throws -> [T] {
    // Inlinable, so the caller specializes the result array and `transform` for its `T`. The JSI calls
    // stay in `forEachBorrowed(count:_:)`, because the C++ types are not visible outside this module.
    // The array initializer gets a nonisolated closure here, so it has no executor check.
    let count = self.length
    return try [T](unsafeUninitializedCapacity: count) { buffer, initializedCount in
      try forEachBorrowed(count: count) { element in
        buffer.initializeElement(at: initializedCount, to: try transform(element))
        initializedCount += 1
      }
    }
  }

  /// Lends the first `count` elements to `body` in order, each as a `JavaScriptBorrowedValue` that is valid
  /// only for the duration of its `body` call.
  @usableFromInline
  internal func forEachBorrowed(count: Int, _ body: (borrowing JavaScriptBorrowedValue) throws -> Void) throws {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    var element = facebook.jsi.Value.undefined()
    for index in 0..<count {
      try throwCppErrorUnlessSucceeded(
        expo.getValueAtIndexInto(jsiRuntime, pointee, index, &element),
        in: runtimeHandle
      )
      try withBorrowed(element, in: jsiRuntime, body)
    }
  }

  /// Converts the JavaScript array to a `JavaScriptValue`.
  ///
  /// - Returns: A `JavaScriptValue` representing this array
  /// - Note: The returned value maintains a reference to the same underlying JavaScript
  ///   array, so modifications to the array in JavaScript will be reflected in the value.
  /// - SeeAlso: `JavaScriptValue.getArray()` for the inverse operation
  public func asValue() -> JavaScriptValue {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    assert(runtime?.isOnOwningThread() ?? true, "A JavaScript value was copied off its runtime's JavaScript thread")
    return JavaScriptValue(runtimeHandle, expo.valueFromArray(jsiRuntime, pointee))
  }

  /// Moves the array into a `JavaScriptValue`, without the clone that ``asValue()`` makes.
  public consuming func takeValue() -> JavaScriptValue {
    return JavaScriptValue(runtimeHandle, expo.takeValueFromArray(&pointee))
  }

  /// Converts the array to a `JavaScriptObject`.
  ///
  /// Since JavaScript arrays are also objects, this method allows you to access the array
  /// as a generic object to use object-specific APIs like property enumeration or prototype
  /// manipulation.
  ///
  /// - Returns: A `JavaScriptObject` representing the same underlying array
  ///
  /// ```swift
  /// let array = try runtime.eval("[1, 2, 3]").getArray()
  /// let object = array.toObject()
  ///
  /// // Access array properties as an object
  /// let length = object.getProperty("length")  // JavaScriptValue(3)
  /// ```
  ///
  /// - Note: The returned object maintains a reference to the same underlying JavaScript
  ///   array, so modifications through either the array or object interface will affect
  ///   the same data.
  /// - SeeAlso: `asValue()` for converting to a `JavaScriptValue`
  public func toObject() -> JavaScriptObject {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    return JavaScriptObject(runtimeHandle, expo.objectFromArray(jsiRuntime, pointee))
  }

  /// Errors that can occur when working with JavaScript arrays.
  public enum Errors: Error, Equatable, CustomStringConvertible {
    /// The specified index is out of the array's valid range.
    ///
    /// - Parameters:
    ///   - index: The invalid index that was accessed
    ///   - length: The actual length of the array
    case indexOutOfRange(index: Int, length: Int)

    public var description: String {
      switch self {
      case .indexOutOfRange(let index, let length):
        return "Index \(index) is out of range for array with length \(length). Valid range is 0..<\(length)."
      }
    }
  }
}

// MARK: - Iteration
//
// JavaScriptArray is ~Copyable and cannot conform to Sequence, because
// Swift's Sequence protocol requires Copyable conformance (the iterator
// would need to store a copy of the array). These methods provide
// equivalent functionality without requiring protocol conformance.

extension JavaScriptArray {
  /// Calls the given closure on each element in the array together with its index, similar to
  /// iterating `Sequence.enumerated()`. Named apart from `forEach(_:)` so a trailing closure is never
  /// ambiguous between the two.
  public func forEachIndexed(_ body: (_ index: Int, _ element: borrowing JavaScriptValue) throws -> Void) rethrows {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    let count = self.length
    for index in 0..<count {
      try body(index, getValueUnchecked(at: index, in: jsiRuntime))
    }
  }

  /// Calls the given closure on each element in the array.
  public func forEach(_ body: (borrowing JavaScriptValue) throws -> Void) rethrows {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    let count = self.length
    for index in 0..<count {
      try body(getValueUnchecked(at: index, in: jsiRuntime))
    }
  }

  /// Returns the result of combining the elements using the given closure.
  public func reduce<Result>(
    _ initialResult: Result,
    _ nextPartialResult: (Result, borrowing JavaScriptValue) throws -> Result
  )
    rethrows -> Result
  {
    guard let jsiRuntime else {
      FatalError.runtimeLost()
    }
    let count = self.length
    var result = initialResult
    for index in 0..<count {
      result = try nextPartialResult(result, getValueUnchecked(at: index, in: jsiRuntime))
    }
    return result
  }
}

// MARK: - JavaScriptCodable

// A `JavaScriptArray` argument receives the JS value unconverted, like `JavaScriptValue`, but checked for
// its kind: decoding anything else throws a `TypeError`. The typed wrapper is what the macros steer to
// in place of a free-form `[Any]`.
//
// The borrowed overload is the one a host function argument takes: it reads the kind off the borrowed
// `jsi::Value` and clones it straight into the wrapper, where the default would first clone it into an
// owning `JavaScriptValue` and then again into the wrapper.
extension JavaScriptArray: JavaScriptCodable {
  @inlinable
  public static var decodableKinds: JavaScriptValueKinds {
    return .object
  }

  @JavaScriptActor
  @inlinable
  public static func decode(_ value: borrowing JavaScriptValue, in runtime: borrowing JavaScriptRuntime) throws
    -> JavaScriptArray
  {
    return try value.asArray()
  }

  @JavaScriptActor
  @inlinable
  public static func decode(_ value: borrowing JavaScriptBorrowedValue, in runtime: borrowing JavaScriptRuntime) throws
    -> JavaScriptArray
  {
    return try value.asArray(in: runtime)
  }

  @JavaScriptActor
  @inlinable
  public static func encode(_ value: consuming JavaScriptArray, in runtime: borrowing JavaScriptRuntime) throws
    -> JavaScriptValue
  {
    return value.takeValue()
  }
}
