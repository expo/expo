import ExpoModulesJSI
import Testing

@Suite
@JavaScriptActor
struct JavaScriptBorrowedValueTests {
  let runtime = JavaScriptRuntime()

  @Test
  func `reads primitives without copying`() throws {
    let buffer = try JavaScriptValuesBuffer.allocate(in: runtime, with: 42, "hello", true)

    // The view is `~Copyable`, so compare accessor results against literals rather than passing the
    // view into `#expect` — the macro captures its operand and would otherwise require `Copyable`.
    let number = buffer.borrowedValue(at: 0)
    #expect(number.isNumber() == true)
    #expect(number.getInt() == 42)
    #expect(number.getDouble() == 42)

    let string = buffer.borrowedValue(at: 1)
    #expect(string.isString() == true)
    #expect(string.getString() == "hello")

    let bool = buffer.borrowedValue(at: 2)
    #expect(bool.isBool() == true)
    #expect(bool.getBool() == true)
  }

  @Test
  func `withUnsafePointee lends the address of the borrowed value`() throws {
    let buffer = try JavaScriptValuesBuffer.allocate(in: runtime, with: 42, "hello")
    let string = buffer.borrowedValue(at: 1).withUnsafePointee { pointer in
      return JavaScriptBorrowedValue(runtime, unsafeValuePointer: pointer).getString()
    }
    #expect(string == "hello")
  }

  @Test
  func `getString preserves non-ASCII, empty and long strings`() throws {
    let long = String(repeating: "ą", count: 2000)
    let buffer = try JavaScriptValuesBuffer.allocate(in: runtime, with: "żółć 世界 🎉", "", long)
    #expect(buffer.borrowedValue(at: 0).getString() == "żółć 世界 🎉")
    #expect(buffer.borrowedValue(at: 1).getString() == "")
    #expect(buffer.borrowedValue(at: 2).getString() == long)
  }

  @Test
  func `getString leaves the borrowed string intact`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    buffer.emplace(try runtime.eval("'żółć ' + 'hello'.repeat(2)"), at: 0)
    for _ in 0..<1000 {
      #expect(buffer.borrowedValue(at: 0).getString() == "żółć hellohello")
    }
    runtime.collectGarbage()
    #expect(buffer.borrowedValue(at: 0).isString() == true)
    #expect(buffer.borrowedValue(at: 0).getString() == "żółć hellohello")
  }

  @Test
  func `recognizes null and undefined`() {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    buffer.emplace(JavaScriptValue.null(), at: 0)
    buffer.emplace(JavaScriptValue.undefined(), at: 1)

    let null = buffer.borrowedValue(at: 0)
    #expect(null.isNull() == true)
    #expect(null.isUndefined() == false)

    let undefined = buffer.borrowedValue(at: 1)
    #expect(undefined.isUndefined() == true)
    #expect(undefined.isNull() == false)
  }

  @Test
  func `throwing accessors validate the type`() throws {
    let buffer = try JavaScriptValuesBuffer.allocate(in: runtime, with: 42, "hello")

    #expect(try buffer.borrowedValue(at: 0).asInt() == 42)
    #expect(try buffer.borrowedValue(at: 0).asDouble() == 42)
    #expect(try buffer.borrowedValue(at: 1).asString() == "hello")

    #expect(throws: JavaScriptValue.TypeError.self) {
      try buffer.borrowedValue(at: 0).asString()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      try buffer.borrowedValue(at: 1).asInt()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      try buffer.borrowedValue(at: 1).asBool()
    }
  }

  @Test
  func `copied materializes an owning value`() throws {
    let buffer = try JavaScriptValuesBuffer.allocate(in: runtime, with: "owned")
    let owning = buffer.borrowedValue(at: 0).copied(in: runtime)

    #expect(try owning.asString() == "owned")
  }

  @Test
  func `recognizes objects`() {
    let object = runtime.createObject()
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    buffer.emplace(object.asValue(), at: 0)

    let view = buffer.borrowedValue(at: 0)
    #expect(view.isObject() == true)
    #expect(view.isNumber() == false)
  }

  @Test
  func `asArray(in:) accepts only arrays`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    buffer.emplace(try runtime.eval("[1, 2]"), at: 0)
    buffer.emplace(try runtime.eval("({ length: 2 })"), at: 1)

    #expect(try buffer.borrowedValue(at: 0).asArray(in: runtime).length == 2)
    #expect(try buffer.borrowedValue(at: 1).asObject(in: runtime).getProperty("length").getInt() == 2)
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try buffer.borrowedValue(at: 1).asArray(in: runtime)
    }
  }

  @Test
  func `recognizes functions, typed arrays and array buffers`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 5)
    buffer.emplace(try runtime.eval("(() => 1)"), at: 0)
    buffer.emplace(try runtime.eval("new Uint8Array(4)"), at: 1)
    buffer.emplace(try runtime.eval("new ArrayBuffer(8)"), at: 2)
    buffer.emplace(try runtime.eval("({})"), at: 3)
    try buffer.emplace(7, at: 4, in: runtime)
    #expect(buffer.borrowedValue(at: 0).isFunction() == true)
    #expect(buffer.borrowedValue(at: 1).isTypedArray() == true)
    #expect(buffer.borrowedValue(at: 2).isArrayBuffer() == true)

    #expect(buffer.borrowedValue(at: 0).isTypedArray() == false)
    #expect(buffer.borrowedValue(at: 1).isArrayBuffer() == false)
    #expect(buffer.borrowedValue(at: 2).isFunction() == false)
    #expect(buffer.borrowedValue(at: 3).isFunction() == false)
    #expect(buffer.borrowedValue(at: 3).isTypedArray() == false)
    #expect(buffer.borrowedValue(at: 3).isArrayBuffer() == false)
    #expect(buffer.borrowedValue(at: 4).isFunction() == false)
    #expect(buffer.borrowedValue(at: 4).isTypedArray() == false)
    #expect(buffer.borrowedValue(at: 4).isArrayBuffer() == false)
  }

  @Test
  func `getTypedArray and getArrayBuffer read the borrowed object`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    buffer.emplace(try runtime.eval("new Int16Array([1, 2, 3])"), at: 0)
    buffer.emplace(try runtime.eval("new ArrayBuffer(8)"), at: 1)
    let typedArray = buffer.borrowedValue(at: 0).getTypedArray(in: runtime)
    #expect(typedArray.kind == .Int16Array)
    #expect(typedArray.length == 3)
    #expect(typedArray.byteLength == 6)

    let arrayBuffer = buffer.borrowedValue(at: 1).getArrayBuffer(in: runtime)
    #expect(arrayBuffer.size == 8)
  }

  @Test
  func `getBigInt reads the borrowed BigInt`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    buffer.emplace(try runtime.eval("-9007199254740993n"), at: 0)
    #expect(try buffer.borrowedValue(at: 0).getBigInt(in: runtime).asInt64() == -9_007_199_254_740_993)
  }

  @Test
  func `kind matches the kind of the owning value`() throws {
    let sources = ["undefined", "null", "true", "1.5", "10n", "Symbol('s')", "'text'", "(() => 1)", "({})", "[1]"]
    for source in sources {
      let value = try runtime.eval(source)
      let expected = value.kind
      let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
      buffer.emplace(value, at: 0)
      #expect(buffer.borrowedValue(at: 0).kind == expected, "kind of \(source)")
    }
  }

  @Test
  func `borrows a value from a raw pointer`() throws {
    let value = try runtime.eval("({ name: 'expo' })")
    let name = value.withUnsafePointee { pointer in
      JavaScriptBorrowedValue(runtime, unsafeValuePointer: pointer).getObject(in: runtime).getProperty("name")
        .getString()
    }
    #expect(name == "expo")
  }

  @Test
  func `isEqual(to:) compares strings by content`() throws {
    // Built at run time, so the borrowed string and `name` are different strings with the same content.
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    buffer.emplace(try runtime.eval("'pi' + 'ng'"), at: 0)
    let name = try runtime.eval("'ping'")
    let otherName = try runtime.eval("'pong'")

    let isEqualToName = buffer.borrowedValue(at: 0).isEqual(to: name)
    let isEqualToOtherName = buffer.borrowedValue(at: 0).isEqual(to: otherName)
    #expect(isEqualToName == true)
    #expect(isEqualToOtherName == false)
    #expect(buffer.borrowedValue(at: 0).getString() == "ping")
  }

  @Test
  func `isEqual(to:) follows strict equality`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 6)
    try buffer.emplace(42, at: 0, in: runtime)
    buffer.emplace(try runtime.eval("NaN"), at: 1)
    buffer.emplace(try runtime.eval("-0"), at: 2)
    try buffer.emplace("42", at: 3, in: runtime)
    buffer.emplace(JavaScriptValue.null(), at: 4)
    buffer.emplace(JavaScriptValue.undefined(), at: 5)

    let numbers = buffer.borrowedValue(at: 0).isEqual(to: .number(42))
    let nans = buffer.borrowedValue(at: 1).isEqual(to: try runtime.eval("NaN"))
    let zeros = buffer.borrowedValue(at: 2).isEqual(to: .number(0))
    let stringAndNumber = buffer.borrowedValue(at: 3).isEqual(to: .number(42))
    let nulls = buffer.borrowedValue(at: 4).isEqual(to: .null())
    let nullAndUndefined = buffer.borrowedValue(at: 4).isEqual(to: .undefined())
    let undefineds = buffer.borrowedValue(at: 5).isEqual(to: .undefined())
    #expect(numbers == true)
    #expect(nans == false)
    #expect(zeros == true)
    #expect(stringAndNumber == false)
    #expect(nulls == true)
    #expect(nullAndUndefined == false)
    #expect(undefineds == true)
  }

  @Test
  func `isEqual(to:) compares objects by identity`() throws {
    let object = try runtime.eval("globalThis.object = { a: 1 }")
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    buffer.emplace(try runtime.eval("object"), at: 0)
    buffer.emplace(try runtime.eval("({ a: 1 })"), at: 1)

    let sameObject = buffer.borrowedValue(at: 0).isEqual(to: object)
    let equalObject = buffer.borrowedValue(at: 1).isEqual(to: object)
    #expect(sameObject == true)
    #expect(equalObject == false)
  }
}
