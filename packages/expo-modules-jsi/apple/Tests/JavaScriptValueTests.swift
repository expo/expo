import ExpoModulesJSI
import Foundation
import Testing

@Suite
@JavaScriptActor
struct JavaScriptValueTests {
  let runtime = JavaScriptRuntime()

  @Test
  func `create undefined`() {
    #expect(JavaScriptValue.undefined().isUndefined() == true)
    #expect(JavaScriptValue.undefined().isNull() == false)
    #expect(JavaScriptValue.undefined().isNumber() == false)
  }

  @Test
  func `create null`() {
    #expect(JavaScriptValue.null().isNull() == true)
    #expect(JavaScriptValue.null().isUndefined() == false)
    #expect(JavaScriptValue.null().isString() == false)
  }

  @Test
  func `create bool`() {
    let trueValue = JavaScriptValue(runtime, true)
    let falseValue = JavaScriptValue(runtime, false)
    #expect(trueValue.getBool() == true)
    #expect(falseValue.getBool() == false)
  }

  @Test
  func `create number`() {
    let value = JavaScriptValue(runtime, 12.34)
    #expect(value.getInt() == 12)
    #expect(value.getDouble() == 12.34)
  }

  @Test
  func `copy`() {
    let value = JavaScriptValue(runtime, "test")
    let copiedValue = value.copy()
    #expect(copiedValue.getString() == "test")
    #expect((copiedValue == value) == true)
  }

  @Test
  func `toString`() throws {
    #expect(JavaScriptValue(runtime, 20).toString() == "20")
    #expect(runtime.createObject().asValue().toString() == "[object Object]")
    #expect(try runtime.eval("({ toString() { return 'str' }})").toString() == "str")
  }

  @Test
  func `equality`() {
    let number = JavaScriptValue(runtime, 21)
    let string = JavaScriptValue(runtime, "test")
    let null = JavaScriptValue.null()
    let undefined = JavaScriptValue.undefined()
    #expect((number == number) == true)
    #expect((string == string) == true)
    #expect((number == string) == false)
    #expect((number != string) == true)
    #expect((number != null) == true)
    #expect((string == null) == false)
    #expect((null == undefined) == false)
  }

  @Test
  func `equality of runtime-free booleans`() {
    #expect((JavaScriptValue.true() == JavaScriptValue.false()) == false)
    #expect((JavaScriptValue.true() == JavaScriptValue(runtime, true)) == true)
    #expect((JavaScriptValue(runtime, false) != JavaScriptValue.true()) == true)
  }

  @Test
  func `equality of runtime-free numbers`() {
    #expect((JavaScriptValue.number(21) == JavaScriptValue(runtime, 21)) == true)
    #expect((JavaScriptValue.number(10) == JavaScriptValue.number(6)) == false)
    #expect((JavaScriptValue.number(48) == JavaScriptValue.number(48)) == true)
  }

  @Test
  func `object type checks of runtime-free values are false`() {
    func expectNoObjectType(_ value: borrowing JavaScriptValue) {
      #expect(value.isArray() == false)
      #expect(value.isFunction() == false)
      #expect(value.isTypedArray() == false)
      #expect(value.isArrayBuffer() == false)
    }
    expectNoObjectType(.number(42))
    expectNoObjectType(.null())
    expectNoObjectType(.undefined())
  }

  // MARK: - getString round-trip

  @Test
  func `getString returns ASCII unchanged`() throws {
    let value = try runtime.eval("'hello world'")
    #expect(value.getString() == "hello world")
  }

  @Test
  func `getString returns empty string`() throws {
    let value = try runtime.eval("''")
    #expect(value.getString() == "")
  }

  @Test
  func `getString returns BMP non-ASCII unchanged`() throws {
    let value = try runtime.eval("'café — déjà vu'")
    #expect(value.getString() == "café — déjà vu")
  }

  @Test
  func `getString preserves non-BMP characters via surrogate pairs`() throws {
    let value = try runtime.eval("'🎉🚀'")
    let result = value.getString()
    #expect(result == "🎉🚀")
    #expect(result.unicodeScalars.count == 2)
  }

  @Test
  func `getString handles mixed scripts`() throws {
    let value = try runtime.eval("'Hello, 世界! Привет 🌍'")
    #expect(value.getString() == "Hello, 世界! Привет 🌍")
  }

  @Test
  func `getString handles long ASCII string`() throws {
    let long = String(repeating: "x", count: 10_000)
    let value = JavaScriptValue(runtime, long)
    #expect(value.getString() == long)
  }

  @Test
  func `getString narrows ASCII-only strings that the engine stores as UTF-16`() throws {
    // Hermes keeps the encoding of a string when it slices it, so slicing a non-ASCII character
    // off a UTF-16 string leaves ASCII text in UTF-16 storage.
    for count in [2, 5, 15, 16, 17, 31, 32, 33, 64, 100, 511, 512, 4096] {
      let value = try runtime.eval("('\\u0100' + 'a'.repeat(\(count))).slice(1)")
      #expect(value.getString() == String(repeating: "a", count: count))
    }
    let boundary = try runtime.eval("('\\u0100' + '\\u007F'.repeat(40)).slice(1)")
    #expect(boundary.getString() == String(repeating: "\u{7F}", count: 40))
  }

  @Test
  func `getString keeps non-ASCII units next to long ASCII runs`() throws {
    func a(_ count: Int) -> String {
      return String(repeating: "a", count: count)
    }
    let cases: [(source: String, expected: String)] = [
      ("'a'.repeat(100) + '\\u00E9'", a(100) + "\u{E9}"),
      ("'\\u00E9' + 'a'.repeat(100)", "\u{E9}" + a(100)),
      ("'a'.repeat(33) + '\\u0080'", a(33) + "\u{80}"),
      ("'a'.repeat(20) + '\\u0100' + 'a'.repeat(20)", a(20) + "\u{100}" + a(20)),
      ("'\\u0100'.repeat(40)", String(repeating: "\u{100}", count: 40)),
      ("'\\u0080'.repeat(4096)", String(repeating: "\u{80}", count: 4096)),
      ("'a'.repeat(4095) + '\\uD83C\\uDF89'", a(4095) + "\u{1F389}"),
    ]
    for (source, expected) in cases {
      #expect(try runtime.eval(source).getString() == expected, "\(source)")
    }
  }

  @Test
  func `getString handles string built with String(runtime, ...)`() {
    let value = JavaScriptValue(runtime, "round-trip 🎉")
    #expect(value.getString() == "round-trip 🎉")
  }

  @Test
  func `toString returns BMP and non-BMP characters unchanged`() throws {
    let value = try runtime.eval("({ toString() { return 'café 世界 🎉' } })")
    let result = value.toString()
    #expect(result == "café 世界 🎉")
  }

  @Test
  func `toString preserves non-BMP characters via surrogate pairs`() throws {
    let value = try runtime.eval("({ toString() { return '🌍🚀' } })")
    let result = value.toString()
    #expect(result == "🌍🚀")
    #expect(result.unicodeScalars.count == 2)
  }

  @Test
  func `getString preserves embedded null characters`() throws {
    let value = try runtime.eval("'a\\u0000b'")
    let result = value.getString()
    #expect(result == "a\u{0000}b")
    #expect(result.utf8.count == 3)
  }

  @Test
  func `getString handles lone surrogate code units deterministically`() throws {
    let value = try runtime.eval("'\\uD800'")
    let result = value.getString()
    #expect(result == "\u{FFFD}")
  }

  @Test
  func `getString repairs lone surrogates the same way as the standard library`() throws {
    // High surrogate followed by a non-surrogate, a stray low surrogate, and a high surrogate at the
    // very end each become one U+FFFD, exactly like `String(decoding:as: UTF16.self)`.
    let value = try runtime.eval("'a\\uD800b\\uDC00c\\uD83C\\uDF89\\uD800'")
    let units: [UInt16] = [0x61, 0xD800, 0x62, 0xDC00, 0x63, 0xD83C, 0xDF89, 0xD800]
    #expect(value.getString() == String(decoding: units, as: UTF16.self))
    #expect(value.getString() == "a\u{FFFD}b\u{FFFD}c🎉\u{FFFD}")
  }

  @Test
  func `getString covers every UTF-8 width below the bulk threshold`() throws {
    let value = try runtime.eval("'a\\u00E9\\u4E2D\\uD83C\\uDF89'.repeat(100)")
    #expect(value.getString() == String(repeating: "aé中🎉", count: 100))
    #expect(value.getString().utf8.count == 1000)
  }

  @Test
  func `getString handles long non-ASCII string`() throws {
    let value = try runtime.eval("'ą'.repeat(2000)")
    #expect(value.getString() == String(repeating: "ą", count: 2000))
  }

  @Test
  func `getString handles string built by concatenation`() throws {
    let value = try runtime.eval(
      "(() => { let s = ''; for (let i = 0; i < 300; i++) s += i % 2 ? 'abc' : 'żółć🎉'; return s; })()"
    )
    let expected = (0..<300).map { $0 % 2 == 1 ? "abc" : "żółć🎉" }.joined()
    #expect(value.getString() == expected)
  }

  @Test
  func `getString leaves the value's string intact`() throws {
    let value = try runtime.eval("'żółć ' + 'hello'.repeat(2)")
    for _ in 0..<1000 {
      #expect(value.getString() == "żółć hellohello")
    }
    runtime.collectGarbage()
    #expect(value.isString() == true)
    #expect(value.getString() == "żółć hellohello")
  }

  @Test
  func `String(runtime, ...) round-trips an empty string`() {
    let value = JavaScriptValue(runtime, "")
    #expect(value.isString() == true)
    #expect(value.getString() == "")
  }

  @Test
  func `String(runtime, ...) round-trips a bridged string`() {
    let bridged = NSString(string: "café 世界 🎉") as String
    let value = JavaScriptValue(runtime, bridged)
    #expect(value.getString() == "café 世界 🎉")
  }

  @Test
  func `String(runtime, ...) round-trips a long non-ASCII string`() {
    let long = String(repeating: "ż", count: 5_000)
    let value = JavaScriptValue(runtime, long)
    #expect(value.getString() == long)
  }

  // MARK: - String as JavaScriptRepresentable

  @Test
  func `String.fromJavaScriptValue preserves non-ASCII`() throws {
    let value = try runtime.eval("'żółć 世界 🎉'")
    #expect(String.fromJavaScriptValue(value) == "żółć 世界 🎉")
  }

  @Test
  func `String.toJavaScriptValue preserves non-ASCII`() {
    let value = "żółć 世界 🎉".toJavaScriptValue(in: runtime)
    #expect(value.getString() == "żółć 世界 🎉")
  }

  @Test
  func `dictionary with ASCII keys and non-ASCII values round-trips through JavaScriptRepresentable`() throws {
    let value = try runtime.eval("({ a: 'żółć', b: '🎉' })")
    let dictionary = [String: String].fromJavaScriptValue(value)
    #expect(dictionary == ["a": "żółć", "b": "🎉"])
  }

  @Test
  func `dictionary with non-ASCII keys round-trips through JavaScriptRepresentable`() throws {
    let value = try runtime.eval("({ 'café': 'one', '日本語': 'two' })")
    let dictionary = [String: String].fromJavaScriptValue(value)
    #expect(dictionary == ["café": "one", "日本語": "two"])
  }

  @Test
  func `dictionary with non-ASCII keys encodes to JavaScript`() throws {
    let value = ["café": "one", "": "empty"].toJavaScriptValue(in: runtime)
    runtime.global().setProperty("dict", value: value)
    #expect(try runtime.eval("dict['café'] === 'one' && dict[''] === 'empty'").getBool() == true)
  }

  @Test
  func `array of non-ASCII strings round-trips through JavaScriptRepresentable`() throws {
    let value = try runtime.eval("['café', '日本語', '']")
    #expect([String].fromJavaScriptValue(value) == ["café", "日本語", ""])
  }

  @Test
  func `dictionary with an empty key round-trips through JavaScriptRepresentable`() throws {
    let value = try runtime.eval("({ '': 'empty' })")
    let dictionary = [String: String].fromJavaScriptValue(value)
    #expect(dictionary == ["": "empty"])
  }

  // MARK: - Type Checking Tests

  @Test
  func `isSymbol for symbol value`() throws {
    let symbol = try runtime.eval("Symbol('test')")
    #expect(symbol.isSymbol() == true)
    #expect(symbol.isString() == false)
    #expect(symbol.isNumber() == false)
  }

  @Test
  func `isSymbol for non-symbol values`() {
    #expect(JavaScriptValue(runtime, "string").isSymbol() == false)
    #expect(JavaScriptValue(runtime, 42).isSymbol() == false)
    #expect(JavaScriptValue.undefined().isSymbol() == false)
  }

  @Test
  func `isTypedArray for typed arrays`() throws {
    let int8Array = try runtime.eval("new Int8Array([1, 2, 3])")
    let uint8Array = try runtime.eval("new Uint8Array([1, 2, 3])")
    let float32Array = try runtime.eval("new Float32Array([1.0, 2.0])")
    #expect(int8Array.isTypedArray() == true)
    #expect(uint8Array.isTypedArray() == true)
    #expect(float32Array.isTypedArray() == true)
  }

  @Test
  func `isTypedArray for non-typed arrays`() throws {
    let regularArray = try runtime.eval("[1, 2, 3]")
    let object = runtime.createObject().asValue()
    #expect(regularArray.isTypedArray() == false)
    #expect(object.isTypedArray() == false)
    #expect(JavaScriptValue(runtime, 42).isTypedArray() == false)
  }

  @Test
  func `is method for Promise`() throws {
    let promise = try runtime.eval("Promise.resolve(42)")
    #expect(promise.is("Promise") == true)
    #expect(promise.is("Array") == false)
    #expect(promise.is("Object") == true)
  }

  @Test
  func `is method for Date`() throws {
    let date = try runtime.eval("new Date()")
    #expect(date.is("Date") == true)
    #expect(date.is("Array") == false)
    #expect(date.is("Promise") == false)
  }

  @Test
  func `is method for Array`() throws {
    let array = try runtime.eval("[1, 2, 3]")
    #expect(array.is("Array") == true)
    #expect(array.is("Date") == false)
  }

  @Test
  func `is method for Error`() throws {
    let error = try runtime.eval("new Error('test')")
    #expect(error.is("Error") == true)
    #expect(error.is("Array") == false)
  }

  @Test
  func `is method for custom class`() throws {
    let instance = try runtime.eval("function MyClass() {}; new MyClass()")
    #expect(instance.is("MyClass") == true)
    #expect(instance.is("Array") == false)
  }

  @Test
  func `is method for non-object values`() {
    let number = JavaScriptValue(runtime, 42)
    let string = JavaScriptValue(runtime, "test")
    #expect(number.is("Number") == false)
    #expect(string.is("String") == false)
  }

  // MARK: - JSON Stringify

  @Test
  func `jsonStringify basic test`() throws {
    let jsonString = "{\"expoSdkVersion\":56}"
    let value = try runtime.eval("(\(jsonString))")
    #expect((try value.jsonStringify() == jsonString) == true)
  }

  @Test
  func `jsonStringify with array replacer`() throws {
    let obj = try runtime.eval("({ name: 'Alice', age: 30, city: 'Paris' })")
    let replacer = try runtime.eval("['name', 'age']")
    let json = try obj.jsonStringify(replacer: replacer)
    #expect(json == "{\"name\":\"Alice\",\"age\":30}")
  }

  @Test
  func `jsonStringify with function replacer`() throws {
    let obj = try runtime.eval("({ a: 1, b: 2, c: 3 })")
    let replacer = try runtime.eval("(key, value) => typeof value === 'number' ? value * 2 : value")
    let json = try obj.jsonStringify(replacer: replacer)
    #expect(json == "{\"a\":2,\"b\":4,\"c\":6}")
  }

  @Test
  func `jsonStringify with space as number`() throws {
    let obj = try runtime.eval("({ name: 'Bob', age: 25 })")
    let space = JavaScriptValue(runtime, 2)
    let json = try obj.jsonStringify(space: space)
    #expect(json?.contains("  \"name\"") == true)
    #expect(json?.contains("  \"age\"") == true)
  }

  @Test
  func `jsonStringify with space as string`() throws {
    let obj = try runtime.eval("({ x: 1, y: 2 })")
    let space = JavaScriptValue(runtime, "  ")
    let json = try obj.jsonStringify(space: space)
    #expect(json?.contains("  \"x\"") == true)
  }

  @Test
  func `jsonStringify with custom space string`() throws {
    let obj = try runtime.eval("({ a: 1 })")
    let space = JavaScriptValue(runtime, "--")
    let json = try obj.jsonStringify(space: space)
    #expect(json?.contains("--\"a\"") == true)
  }

  @Test
  func `jsonStringify returns nil for undefined`() throws {
    let undefined = JavaScriptValue.undefined()
    let json = try undefined.jsonStringify()
    #expect(json == nil)
  }

  @Test
  func `jsonStringify for array`() throws {
    let array = try runtime.eval("[1, 2, 3, 4]")
    let json = try array.jsonStringify()
    #expect(json == "[1,2,3,4]")
  }

  @Test
  func `jsonStringify for nested object`() throws {
    let obj = try runtime.eval("({ person: { name: 'Alice', details: { age: 30 } } })")
    let json = try obj.jsonStringify()
    #expect(json == "{\"person\":{\"name\":\"Alice\",\"details\":{\"age\":30}}}")
  }

  @Test
  func `jsonStringify for string value`() throws {
    let str = JavaScriptValue(runtime, "hello")
    let json = try str.jsonStringify()
    #expect(json == "\"hello\"")
  }

  @Test
  func `jsonStringify for boolean values`() throws {
    let trueVal = JavaScriptValue(runtime, true)
    let falseVal = JavaScriptValue(runtime, false)
    #expect(try trueVal.jsonStringify() == "true")
    #expect(try falseVal.jsonStringify() == "false")
  }

  @Test
  func `jsonStringify for null`() throws {
    let null = JavaScriptValue.null()
    let json = try null.jsonStringify()
    #expect(json == "null")
  }

  @Test
  func `jsonStringify omits functions`() throws {
    let obj = try runtime.eval("({ name: 'Alice', fn: function() {} })")
    let json = try obj.jsonStringify()
    #expect(json == "{\"name\":\"Alice\"}")
  }

  @Test
  func `jsonStringify omits undefined properties`() throws {
    let obj = try runtime.eval("({ a: 1, b: undefined, c: 2 })")
    let json = try obj.jsonStringify()
    #expect(json == "{\"a\":1,\"c\":2}")
  }

  @Test
  func `jsonStringify with both replacer and space`() throws {
    let obj = try runtime.eval("({ name: 'Alice', age: 30, city: 'Paris' })")
    let replacer = try runtime.eval("['name', 'age']")
    let space = JavaScriptValue(runtime, 2)
    let json = try obj.jsonStringify(replacer: replacer, space: space)
    #expect(json?.contains("\"name\"") == true)
    #expect(json?.contains("\"age\"") == true)
    #expect(json?.contains("city") == false)
    #expect(json?.contains("  ") == true)
  }

  // MARK: - JSON Parse (fromJSON)

  @Test
  func `fromJSON parses objects, arrays, and primitives from Data and String`() throws {
    let json =
      #"{"name":"Expo","version":59,"enabled":true,"empty":null,"tags":["a","🚀"],"url":"https://expo.dev/a/b"}"#
    let fromString = try JavaScriptValue.fromJSON(json, in: runtime)
    let fromData = try JavaScriptValue.fromJSON(Data(json.utf8), in: runtime)

    let object = fromData.getObject()
    #expect(object.getProperty("name").getString() == "Expo")
    #expect(object.getProperty("version").getInt() == 59)
    #expect(object.getProperty("enabled").getBool() == true)
    #expect(object.getProperty("empty").isNull() == true)
    #expect(object.getProperty("url").getString() == "https://expo.dev/a/b")
    let tags = object.getProperty("tags").getArray()
    #expect(tags.length == 2)
    #expect(tags[0].getString() == "a")
    #expect(tags[1].getString() == "🚀")

    #expect(try fromString.jsonStringify() == (try fromData.jsonStringify()))

    #expect(try JavaScriptValue.fromJSON("null", in: runtime).isNull() == true)
    #expect(try JavaScriptValue.fromJSON("true", in: runtime).getBool() == true)
    #expect(try JavaScriptValue.fromJSON("false", in: runtime).getBool() == false)
    #expect(try JavaScriptValue.fromJSON("42.5", in: runtime).getDouble() == 42.5)
    #expect(try JavaScriptValue.fromJSON(#""hello""#, in: runtime).getString() == "hello")
    #expect(try JavaScriptValue.fromJSON("[1,2,3]", in: runtime).getArray().length == 3)
  }

  @Test
  func `fromJSON throws JavaScriptError on empty or invalid JSON`() throws {
    #expect(throws: JavaScriptError.self) {
      _ = try JavaScriptValue.fromJSON(Data(), in: runtime)
    }
    #expect(throws: JavaScriptError.self) {
      _ = try JavaScriptValue.fromJSON("", in: runtime)
    }
    #expect(throws: JavaScriptError.self) {
      _ = try JavaScriptValue.fromJSON("{invalid", in: runtime)
    }
    #expect(throws: JavaScriptError.self) {
      _ = try JavaScriptValue.fromJSON(Data([0xff, 0xfe]), in: runtime)
    }
  }

  @Test
  func `fromJSON ignores monkey-patched JSON.parse`() throws {
    try runtime.eval("const origParse = JSON.parse; JSON.parse = () => { throw new Error('boom'); };")
    defer { _ = try? runtime.eval("JSON.parse = origParse;") }

    let value = try JavaScriptValue.fromJSON(#"{"ok":true}"#, in: runtime)
    #expect(value.getObject().getProperty("ok").getBool() == true)
  }

  // MARK: - as* conversion tests

  @Test
  func `asBool returns Bool for boolean values`() throws {
    let trueValue = JavaScriptValue(runtime, true)
    let falseValue = JavaScriptValue(runtime, false)

    #expect(try trueValue.asBool() == true)
    #expect(try falseValue.asBool() == false)
  }

  @Test
  func `asBool throws TypeError for non-boolean values`() throws {
    let numberValue = JavaScriptValue.number(42)
    let stringValue = try runtime.eval("'hello'")

    #expect(throws: JavaScriptValue.TypeError.self) {
      try numberValue.asBool()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      try stringValue.asBool()
    }
  }

  @Test
  func `asInt returns Int for number values`() throws {
    let intValue = try runtime.eval("42")
    let floatValue = try runtime.eval("3.7")

    #expect(try intValue.asInt() == 42)
    #expect(try floatValue.asInt() == 3)
  }

  @Test
  func `asInt throws TypeError for non-number values`() throws {
    let stringValue = try runtime.eval("'123'")
    let boolValue = JavaScriptValue(runtime, true)

    #expect(throws: JavaScriptValue.TypeError.self) {
      try stringValue.asInt()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      try boolValue.asInt()
    }
  }

  @Test
  func `asDouble returns Double for number values`() throws {
    let intValue = try runtime.eval("42")
    let floatValue = try runtime.eval("3.14159")

    #expect(try intValue.asDouble() == 42.0)
    #expect(try floatValue.asDouble() == 3.14159)
  }

  @Test
  func `asDouble throws TypeError for non-number values`() throws {
    let stringValue = try runtime.eval("'3.14'")
    let nullValue = JavaScriptValue.null()

    #expect(throws: JavaScriptValue.TypeError.self) {
      try stringValue.asDouble()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      try nullValue.asDouble()
    }
  }

  @Test
  func `asString returns String for string values`() throws {
    let stringValue = try runtime.eval("'hello world'")
    let emptyString = try runtime.eval("''")

    #expect(try stringValue.asString() == "hello world")
    #expect(try emptyString.asString() == "")
  }

  @Test
  func `asString throws TypeError for non-string values`() throws {
    let numberValue = JavaScriptValue.number(123)
    let objectValue = try runtime.eval("({ key: 'value' })")

    #expect(throws: JavaScriptValue.TypeError.self) {
      try numberValue.asString()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      try objectValue.asString()
    }
  }

  @Test
  func `asObject returns JavaScriptObject for object values`() throws {
    let objectValue = try runtime.eval("({ key: 'value' })")
    let object = try objectValue.asObject()
    #expect(object.getProperty("key").getString() == "value")
  }

  @Test
  func `asObject throws TypeError for non-object values`() throws {
    let numberValue = JavaScriptValue.number(42)
    let stringValue = try runtime.eval("'hello'")

    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try numberValue.asObject()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try stringValue.asObject()
    }
  }

  @Test
  func `asArray returns JavaScriptArray for array values`() throws {
    let arrayValue = try runtime.eval("[1, 2, 3]")
    let array = try arrayValue.asArray()
    #expect(array.length == 3)
  }

  @Test
  func `asArray throws TypeError for non-array values`() throws {
    let objectValue = try runtime.eval("({ key: 'value' })")
    let stringValue = try runtime.eval("'[1,2,3]'")

    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try objectValue.asArray()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try stringValue.asArray()
    }
  }

  @Test
  func `asFunction returns JavaScriptFunction for function values`() throws {
    let functionValue = try runtime.eval("(x) => x * 2")
    let function = try functionValue.asFunction()
    let result = try function.call(arguments: 5)
    #expect(result.getDouble() == 10.0)
  }

  @Test
  func `asFunction throws TypeError for non-function values`() throws {
    let objectValue = try runtime.eval("({ key: 'value' })")
    let arrayValue = try runtime.eval("[1, 2, 3]")

    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try objectValue.asFunction()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try arrayValue.asFunction()
    }
  }

  @Test
  func `asTypedArray returns JavaScriptTypedArray for typed array values`() throws {
    let typedArrayValue = try runtime.eval("new Uint8Array([1, 2, 3])")
    let typedArray = try typedArrayValue.asTypedArray()
    #expect(typedArray.byteLength == 3)
  }

  @Test
  func `asTypedArray throws TypeError for non-typed-array values`() throws {
    let arrayValue = try runtime.eval("[1, 2, 3]")
    let objectValue = try runtime.eval("({ key: 'value' })")

    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try arrayValue.asTypedArray()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try objectValue.asTypedArray()
    }
  }

  @Test
  func `asPromise returns JavaScriptPromise for promise values`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promiseValue = try runtime.eval("Promise.resolve(42)")
      let promise = try promiseValue.asPromise()
      let result = try await promise.await()
      #expect(result.getDouble() == 42.0)
    }
  }

  @Test
  func `asPromise throws TypeError for non-promise values`() throws {
    let objectValue = try runtime.eval("({ key: 'value' })")
    let numberValue = JavaScriptValue(runtime, 42)

    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try objectValue.asPromise()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try numberValue.asPromise()
    }
  }

  // MARK: - ArrayBuffer

  @Test
  func `isArrayBuffer returns true for ArrayBuffer`() throws {
    let value = try runtime.eval("new ArrayBuffer(16)")
    #expect(value.isArrayBuffer() == true)
  }

  @Test
  func `isArrayBuffer returns false for non-ArrayBuffer`() throws {
    let array = try runtime.eval("[1, 2, 3]")
    let object = try runtime.eval("({ key: 'value' })")
    let typedArray = try runtime.eval("new Uint8Array(4)")

    #expect(array.isArrayBuffer() == false)
    #expect(object.isArrayBuffer() == false)
    #expect(typedArray.isArrayBuffer() == false)
  }

  @Test
  func `getArrayBuffer round-trip preserves size`() throws {
    let ab = runtime.createArrayBuffer(size: 32)
    let value = ab.asValue()
    let recovered = value.getArrayBuffer()

    #expect(recovered.size == 32)
    #expect(recovered.byteLength == 32)
  }

  @Test
  func `asArrayBuffer returns ArrayBuffer for valid value`() throws {
    let value = try runtime.eval("new ArrayBuffer(8)")
    let ab = try value.asArrayBuffer()
    #expect(ab.size == 8)
  }

  @Test
  func `asArrayBuffer throws TypeError for non-ArrayBuffer`() throws {
    let object = try runtime.eval("({ key: 'value' })")
    let number = JavaScriptValue(runtime, 42)

    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try object.asArrayBuffer()
    }
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try number.asArrayBuffer()
    }
  }

  // MARK: - Unsafe pointee access

  @Test
  func `withUnsafePointee returns non-null pointee`() {
    let value = JavaScriptValue(runtime, 42)
    value.withUnsafePointee { valuePointee in
      #expect(valuePointee != UnsafeRawPointer(bitPattern: 0))
    }
  }

  @Test
  func `withUnsafePointee returns value from closure`() {
    let value = JavaScriptValue(runtime, 42)
    let result = value.withUnsafePointee { _ in
      return "hello"
    }
    #expect(result == "hello")
  }

  @Test
  func `withUnsafePointee returns same pointee across calls`() {
    let value = JavaScriptValue(runtime, 42)
    let pointee1 = value.withUnsafePointee { return $0 }
    let pointee2 = value.withUnsafePointee { return $0 }
    #expect(pointee1 == pointee2)
  }

  @Test
  func `isThenable is true for a promise or an object with a callable then`() throws {
    #expect(try runtime.eval("Promise.resolve(1)").isThenable())
    #expect(try runtime.eval("({ then() {} })").isThenable())
  }

  @Test
  func `isThenable is false for other values`() throws {
    #expect(try runtime.eval("({ then: 1 })").isThenable() == false)
    #expect(try runtime.eval("({})").isThenable() == false)
    #expect(try runtime.eval("() => {}").isThenable() == false)
    #expect(try runtime.eval("42").isThenable() == false)
    #expect(JavaScriptValue.null().isThenable() == false)
    #expect(JavaScriptValue.undefined().isThenable() == false)
  }

  @Test
  func `isThenable is false when the then getter throws`() throws {
    let value = try runtime.eval("({ get then() { throw new Error('then getter') } })")
    #expect(value.isThenable() == false)
    // The getter's error doesn't stay behind for a later call.
    #expect(try runtime.eval("1 + 1").getInt() == 2)
  }
}

@Suite
@JavaScriptActor
struct JavaScriptValueRuntimeLifetimeTests {
  @Test
  func `runtime-free value kinds keep working after the runtime is gone`() throws {
    var runtime: JavaScriptRuntime? = JavaScriptRuntime()
    let bool = JavaScriptValue(runtime!, true)

    // Values don't keep the runtime alive, so this deallocates it.
    runtime = nil

    // A boolean doesn't need the runtime, so these take the runtime-free paths instead of trapping.
    #expect(try bool.jsonStringify() == "true")
    #expect(bool.copy().getBool() == true)
    #expect(bool.isEqual(to: .true()) == true)
  }
}
