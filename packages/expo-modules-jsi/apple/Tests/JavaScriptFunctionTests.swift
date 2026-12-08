// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Foundation
import Testing

@Suite
@JavaScriptActor
struct JavaScriptFunctionTests {
  @Test
  func `call function without arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.testFn = function() { return 42; }")

    let fn = try runtime.global().getPropertyAsFunction("testFn")
    let result = try fn.call()

    #expect(result.isNumber() == true)
    #expect(result.getInt() == 42)
  }

  @Test
  func `call function with single argument`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.double = function(x) { return x * 2; }")

    let fn = try runtime.global().getPropertyAsFunction("double")
    let result = try fn.call(arguments: 21)

    #expect(result.getInt() == 42)
  }

  @Test
  func `call function with multiple arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.sum = function(a, b, c) { return a + b + c; }")

    let fn = try runtime.global().getPropertyAsFunction("sum")
    let result = try fn.call(arguments: 10, 20, 12)

    #expect(result.getInt() == 42)
  }

  @Test
  func `call function with this binding`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval(
      "globalThis.getValue = function() { return this.value; };",
      "globalThis.obj = { value: 42 };"
    )

    let fn = try runtime.global().getPropertyAsFunction("getValue")
    let obj = try runtime.global().getPropertyAsObject("obj")
    let result = try fn.call(this: obj)

    #expect(result.getInt() == 42)
  }

  @Test
  func `call function with this binding and arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval(
      "globalThis.add = function(x) { return this.value + x; };",
      "globalThis.obj = { value: 40 };"
    )

    let fn = try runtime.global().getPropertyAsFunction("add")
    let obj = try runtime.global().getPropertyAsObject("obj")
    let result = try fn.call(this: obj, arguments: 2)

    #expect(result.getInt() == 42)
  }

  @Test
  func `call function with string arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.concat = function(a, b) { return a + ' ' + b; };")

    let fn = try runtime.global().getPropertyAsFunction("concat")
    let result = try fn.call(arguments: "hello", "world")

    #expect(result.getString() == "hello world")
  }

  @Test
  func `call function with mixed type arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.format = function(name, age) { return name + ' is ' + age + ' years old'; };")

    let fn = try runtime.global().getPropertyAsFunction("format")
    let result = try fn.call(arguments: "Alice", 30)

    #expect(result.getString() == "Alice is 30 years old")
  }

  @Test
  func `call function encodes arguments with their JavaScriptEncodable conformances`() throws {
    let runtime = JavaScriptRuntime()
    let fn = try runtime.eval("(date, big) => (date instanceof Date) + ' ' + typeof big").getFunction()
    let result = try fn.call(arguments: Date(timeIntervalSince1970: 0), Int64(1) << 60)

    #expect(result.getString() == "true bigint")
  }

  @Test
  func `call function throws for an unsafe integer argument and does not call the function`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.called = false")
    let fn = try runtime.eval("(function(a, b) { globalThis.called = true; })").getFunction()

    #expect(throws: UnsafeIntegerException.self) {
      try fn.call(arguments: "first", Int.max)
    }
    #expect(try runtime.eval("called").getBool() == false)
  }

  @Test
  func `call function that returns object`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.makeObj = function(x) { return { value: x }; };")

    let fn = try runtime.global().getPropertyAsFunction("makeObj")
    let result = try fn.call(arguments: 42)

    #expect(result.isObject() == true)
    #expect(result.getObject().getProperty("value").getInt() == 42)
  }

  @Test
  func `call function that returns array`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.makeArray = function(a, b) { return [a, b]; };")

    let fn = try runtime.global().getPropertyAsFunction("makeArray")
    let result = try fn.call(arguments: 1, 2)

    #expect(result.isObject() == true)
    let array = result.getArray()
    #expect(array.length == 2)
    #expect(array[0].getInt() == 1)
    #expect(try array.getValue(at: 1).getInt() == 2)
  }

  @Test
  func `call function that throws error`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.throwError = function() { throw new Error('Test error'); };")

    let fn = try runtime.global().getPropertyAsFunction("throwError")

    #expect(throws: Error.self) {
      try fn.call()
    }
  }

  @Test
  func `error of a call describes the thrown JavaScript error`() throws {
    let runtime = JavaScriptRuntime()
    let fn = try runtime.eval("(function() { throw new Error('Test error'); })").getFunction()

    let error = #expect(throws: (any Error).self) {
      try fn.call()
    }
    #expect(error.map { String(describing: $0) } == "Test error")
  }

  @Test
  func `callAsConstructor creates new instance`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.Person = function(name) { this.name = name; };")

    let constructor = try runtime.global().getPropertyAsFunction("Person")
    let result = try constructor.callAsConstructor("Alice")

    #expect(result.isObject() == true)
    #expect(result.getObject().getProperty("name").getString() == "Alice")
  }

  @Test
  func `callAsConstructor with multiple arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.Point = function(x, y) { this.x = x; this.y = y; };")

    let constructor = try runtime.global().getPropertyAsFunction("Point")
    let result = try constructor.callAsConstructor(10, 20)

    #expect(result.isObject() == true)
    #expect(result.getObject().getProperty("x").getInt() == 10)
    #expect(result.getObject().getProperty("y").getInt() == 20)
  }

  @Test
  func `callAsConstructor without arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.Empty = function() { this.initialized = true; };")

    let constructor = try runtime.global().getPropertyAsFunction("Empty")
    let result = try constructor.callAsConstructor()

    #expect(result.isObject() == true)
    #expect(result.getObject().getProperty("initialized").getBool() == true)
  }

  @Test
  func `asValue returns JavaScriptValue`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.testFn = function() { return 1; }")

    let fn = try runtime.global().getPropertyAsFunction("testFn")
    let value = fn.asValue()

    #expect(value.isObject() == true)
    #expect(value.isFunction() == true)
  }

  @Test
  func `asObject returns JavaScriptObject`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.testFn = function testFn() { return 1; }")
    let fn = try runtime.global().getPropertyAsFunction("testFn")

    // Functions are objects in JavaScript
    #expect(fn.asObject().getProperty("name").getString() == "testFn")
  }

  @Test
  func `function with closure captures variables`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval(
      "globalThis.makeCounter = function() {",
      "  let count = 0;",
      "  return function() {",
      "    return ++count;",
      "  };",
      "};",
      "globalThis.counter = globalThis.makeCounter();"
    )

    let counter = try runtime.global().getPropertyAsFunction("counter")

    let result1 = try counter.call()
    #expect(result1.getInt() == 1)

    let result2 = try counter.call()
    #expect(result2.getInt() == 2)

    let result3 = try counter.call()
    #expect(result3.getInt() == 3)
  }

  @Test
  func `function returns undefined when no return statement`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.noReturn = function() { let x = 1 + 1; };")

    let fn = try runtime.global().getPropertyAsFunction("noReturn")
    let result = try fn.call()

    #expect(result.isUndefined() == true)
  }

  @Test
  func `arrow function can be called`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.arrow = (x, y) => x + y;")

    let fn = try runtime.global().getPropertyAsFunction("arrow")
    let result = try fn.call(arguments: 20, 22)

    #expect(result.getInt() == 42)
  }

  @Test
  func `async function returns promise`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.asyncFn = async function(x) { return x * 2; };")

    let fn = try runtime.global().getPropertyAsFunction("asyncFn")
    let result = try fn.call(arguments: 21)

    #expect(result.isObject() == true)
    #expect(result.is("Promise") == true)
  }

  @Test
  func `JavaScriptRepresentable fromJavaScriptValue converts correctly`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.testFn = function() { return 42; }")

    let value = runtime.global().getProperty("testFn")
    let fn = JavaScriptFunction.fromJavaScriptValue(value)

    #expect(fn.asValue().isFunction() == true)
  }

  @Test
  func `JavaScriptRepresentable toJavaScriptValue converts correctly`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.testFn = function() { return 42; }")

    let fn = try runtime.global().getPropertyAsFunction("testFn")
    let value = fn.toJavaScriptValue(in: runtime)

    #expect(value.isFunction() == true)
    #expect(value.isObject() == true)
  }

  @Test
  func `function properties can be accessed`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval(
      "globalThis.myFunction = function namedFn() { return 1; };",
      "globalThis.myFunction.customProp = 'custom';"
    )

    let fn = try runtime.global().getPropertyAsFunction("myFunction")
    let obj = fn.asObject()

    // Functions have properties like 'name' and 'length'
    #expect(obj.getProperty("name").getString() == "namedFn")
    #expect(obj.getProperty("customProp").getString() == "custom")
  }

  @Test
  func `call with boolean arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.testBool = function(a, b) { return a && !b; };")

    let fn = try runtime.global().getPropertyAsFunction("testBool")
    let result = try fn.call(arguments: true, false)

    #expect(result.getBool() == true)
  }

  @Test
  func `call with null and undefined arguments`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.checkArgs = function(a, b) { return [a === null, b === undefined]; };")

    let fn = try runtime.global().getPropertyAsFunction("checkArgs")
    let arguments = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    arguments.emplace(JavaScriptValue.null(), at: 0)
    arguments.emplace(JavaScriptValue.undefined(), at: 1)
    let result = try fn.call(arguments: arguments)
    let array = result.getArray()

    #expect(try array.getValue(at: 0).getBool() == true)
    #expect(array[1].getBool() == true)
  }

  @Test
  func `call function with emplaced arguments`() throws {
    let runtime = JavaScriptRuntime()
    let fn = try runtime.eval(
      "(count, name, date, options) => `${count}|${name}|${date instanceof Date}|${options.verbose}`"
    ).getFunction()
    let options = try runtime.eval("({ verbose: true })").getObject()
    let result = try fn.call(argumentCount: 4, returning: String.self) { arguments, runtime in
      try arguments.emplace(2.5, at: 0, in: runtime)
      try arguments.emplace("photo.jpg", at: 1, in: runtime)
      try arguments.emplace(Date(), at: 2, in: runtime)
      arguments.emplace(options.asValue(), at: 3)
    }
    #expect(result == "2.5|photo.jpg|true|true")
  }

  @Test
  func `call function passes undefined for arguments that are not emplaced`() throws {
    let runtime = JavaScriptRuntime()
    let fn = try runtime.eval("(function() { return `${arguments.length}|${arguments[1]}`; })").getFunction()
    let result = try fn.call(argumentCount: 2, returning: String.self) { arguments, runtime in
      try arguments.emplace(1, at: 0, in: runtime)
    }
    #expect(result == "2|undefined")
  }

  @Test
  func `call function rethrows an error from emplacing arguments without calling the function`() throws {
    struct EmplaceError: Error {}
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.called = false")
    let fn = try runtime.eval("(function() { globalThis.called = true; })").getFunction()
    #expect(throws: EmplaceError.self) {
      _ = try fn.call(argumentCount: 2) { arguments, runtime in
        try arguments.emplace("emplaced before the error", at: 0, in: runtime)
        throw EmplaceError()
      }
    }
    #expect(try runtime.eval("globalThis.called").asBool() == false)
  }

  @Test
  func `call function throws when the result does not decode as the requested type`() throws {
    let runtime = JavaScriptRuntime()
    let fn = try runtime.eval("(function() { return 'text'; })").getFunction()
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try fn.call(argumentCount: 0, returning: Int.self) { _, _ in }
    }
  }

  // MARK: - JavaScriptCodable

  @Test
  func `decodes and encodes as JavaScriptCodable`() throws {
    let runtime = JavaScriptRuntime()
    let value = try runtime.eval("(function(x) { return x * 2; })")
    let fn = try JavaScriptFunction.decode(value, in: runtime)
    #expect(try fn.call(arguments: 21).getInt() == 42)
    let encoded = try JavaScriptFunction.encode(fn, in: runtime)
    #expect(encoded.isFunction() == true)
    #expect(try encoded.getFunction().call(arguments: 2).getInt() == 4)
  }

  @Test
  func `encodes the same function`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.fn = function() {}")
    let fn = try runtime.global().getPropertyAsFunction("fn")
    let encoded = try JavaScriptFunction.encode(fn, in: runtime)
    let isSame = try runtime.eval("(function(other) { return other === globalThis.fn; })").getFunction()
    let arguments = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 1)
    arguments.emplace(encoded, at: 0)
    let matches = try isSame.call(arguments: arguments).getBool()
    #expect(matches == true)
  }

  @Test
  func `decodes from a borrowed value`() throws {
    let runtime = JavaScriptRuntime()
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    buffer.emplace(try runtime.eval("(function() { return 42; })"), at: 0)
    buffer.emplace(try runtime.eval("({})"), at: 1)
    let fn = try JavaScriptFunction.decode(buffer.borrowedValue(at: 0), in: runtime)
    #expect(try fn.call().getInt() == 42)
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try JavaScriptFunction.decode(buffer.borrowedValue(at: 1), in: runtime)
    }
  }

  @Test
  func `decoding rejects a value that is not a function`() throws {
    let runtime = JavaScriptRuntime()
    let number = try runtime.eval("42")
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try JavaScriptFunction.decode(number, in: runtime)
    }
    let object = try runtime.eval("({})")
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try JavaScriptFunction.decode(object, in: runtime)
    }
  }

  @Test
  func `decodable kinds are objects`() {
    #expect(JavaScriptFunction.decodableKinds == .object)
  }

  @Test
  func `call function returns a decoded function`() throws {
    let runtime = JavaScriptRuntime()
    let fn = try runtime.eval("(function() { return function() { return 'inner'; }; })").getFunction()
    let inner = try fn.call(argumentCount: 0, returning: JavaScriptFunction.self) { _, _ in }
    #expect(try inner.call().getString() == "inner")
  }

  @Test
  func `decoding rejects a runtime-free value`() throws {
    let runtime = JavaScriptRuntime()
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try JavaScriptFunction.decode(JavaScriptValue.number(42), in: runtime)
    }
  }
}
