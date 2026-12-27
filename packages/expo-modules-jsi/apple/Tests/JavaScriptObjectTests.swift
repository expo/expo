import ExpoModulesJSI
import Testing

@Suite
@JavaScriptActor
struct JavaScriptObjectTests {
  let runtime = JavaScriptRuntime()

  // MARK: - Initialization Tests

  @Test
  func `create new empty object`() {
    let object = JavaScriptObject(runtime)
    #expect(object.asValue().isObject() == true)
  }

  @Test
  func `create object from dictionary with strings`() {
    let dict = ["name": "Alice", "city": "Paris"]
    let object = JavaScriptObject(runtime, dict)
    #expect(object.hasProperty("name") == true)
    #expect(object.hasProperty("city") == true)
    #expect(object.getProperty("name").getString() == "Alice")
    #expect(object.getProperty("city").getString() == "Paris")
  }

  @Test
  func `create object from dictionary with numbers`() {
    let dict = ["age": 25, "score": 100]
    let object = JavaScriptObject(runtime, dict)
    #expect(object.getProperty("age").getInt() == 25)
    #expect(object.getProperty("score").getInt() == 100)
  }

  @Test
  func `get property names preserves non-ASCII and empty keys`() throws {
    let object = try runtime.eval("({ 'café': 1, '日本語': 2, '🎉': 3, '': 4 })").getObject()
    #expect(object.getPropertyNames() == ["café", "日本語", "🎉", ""])
  }

  @Test
  func `forEachProperty visits the properties in order`() throws {
    let object = try runtime.eval("({ a: 1, 'café': 'two', c: true })").getObject()
    var names: [String] = []
    var numbers: [Double] = []
    try object.forEachProperty { name, value in
      names.append(name)
      if value.isNumber() {
        numbers.append(value.getDouble())
      }
    }
    #expect(names == ["a", "café", "c"])
    #expect(numbers == [1])
  }

  @Test
  func `forEachProperty visits inherited but not non-enumerable properties`() throws {
    let object = try runtime.eval(
      "Object.create({ inherited: 1 }, { hidden: { value: 2, enumerable: false }, shown: { value: 3, enumerable: true } })"
    ).getObject()
    var names: [String] = []
    try object.forEachProperty { name, _ in
      names.append(name)
    }
    #expect(names == ["shown", "inherited"])
  }

  @Test
  func `forEachProperty doesn't call the body for an empty object`() throws {
    var calls = 0
    try runtime.createObject().forEachProperty { _, _ in
      calls += 1
    }
    #expect(calls == 0)
  }

  @Test
  func `forEachProperty throws JavaScriptError for throwing getter and Proxy ownKeys`() throws {
    let getterObject = try runtime.eval("({ get boom() { throw new Error('getter-boom'); } })").getObject()
    let getterError = #expect(throws: JavaScriptError.self) {
      try getterObject.forEachProperty { _, _ in }
    }
    #expect(getterError?.message.contains("getter-boom") == true)

    let proxy = try runtime.eval("new Proxy({}, { ownKeys() { throw new Error('keys-boom'); } })").getObject()
    let proxyError = #expect(throws: JavaScriptError.self) {
      try proxy.forEachProperty { _, _ in }
    }
    #expect(proxyError?.message.contains("keys-boom") == true)
  }

  // MARK: - Non-ASCII property names

  @Test
  func `getProperty finds non-ASCII and empty names`() throws {
    let object = try runtime.eval("({ 'café': 42, '日本語': 'ok', '🎉': true, '': 'empty' })").getObject()
    #expect(object.getProperty("café").isNumber() == true)
    #expect(object.getProperty("日本語").isString() == true)
    #expect(object.getProperty("🎉").isBool() == true)
    #expect(object.getProperty("").isString() == true)
    #expect(object.getProperty("cafe").isUndefined() == true)
  }

  @Test
  func `hasProperty finds non-ASCII and empty names`() throws {
    let object = try runtime.eval("({ 'café': 42, '': 'empty' })").getObject()
    #expect(object.hasProperty("café") == true)
    #expect(object.hasProperty("") == true)
    #expect(object.hasProperty("cafe") == false)
    #expect(object.hasProperty("naïve") == false)
  }

  @Test
  func `setProperty with a non-ASCII name is visible to JavaScript`() throws {
    let object = JavaScriptObject(runtime)
    object.setProperty("café", value: 42.0)
    object.setProperty("日本語", value: JavaScriptValue(runtime, "ok"))
    object.setProperty("🎉", JavaScriptObject(runtime))
    object.setProperty("", value: true)
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("obj['café'] === 42 && obj['日本語'] === 'ok' && obj[''] === true").getBool() == true)
    #expect(try runtime.eval("typeof obj['🎉']").getString() == "object")
    #expect(try runtime.eval("Object.keys(obj).join(',')").getString() == "café,日本語,🎉,")
  }

  @Test
  func `deleteProperty removes a non-ASCII name`() throws {
    let object = try runtime.eval("({ 'café': 42, 'cafe': 1 })").getObject()
    object.deleteProperty("café")
    #expect(object.hasProperty("café") == false)
    #expect(object.hasProperty("cafe") == true)
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("'café' in obj").getBool() == false)
  }

  @Test
  func `defineProperty with a non-ASCII name is visible to JavaScript`() throws {
    let object = JavaScriptObject(runtime)
    object.defineProperty("café", value: 42.0, options: [.enumerable])
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("obj['café']").getInt() == 42)
  }

  @Test
  func `defineProperty leaves a frozen object unchanged`() throws {
    let object = try runtime.eval("Object.freeze({})").getObject()
    object.defineProperty("value", value: 1, options: [.enumerable])
    object.defineProperty("descriptor", descriptor: .init(value: JavaScriptValue(runtime, 2)))
    object.defineProperty("object", descriptor: runtime.createObject())
    #expect(object.getPropertyNames().isEmpty)
    #expect(object.hasProperty("descriptor") == false)
  }

  @Test
  func `defineProperty keeps a non-configurable property`() {
    let object = JavaScriptObject(runtime)
    object.defineProperty("test", value: 1)
    object.defineProperty("test", value: 2)
    #expect(object.getProperty("test").getInt() == 1)
  }

  @Test
  func `defineProperty sets false attributes of an existing property`() throws {
    let object = JavaScriptObject(runtime)
    object.defineProperty("test", value: 1, options: [.configurable, .enumerable, .writable])
    object.defineProperty("test", value: 2)
    runtime.global().setProperty("obj", object)

    let descriptor = try runtime.eval("Object.getOwnPropertyDescriptor(obj, 'test')").getObject()
    #expect(descriptor.getProperty("value").getInt() == 2)
    #expect(descriptor.getProperty("configurable").getBool() == false)
    #expect(descriptor.getProperty("enumerable").getBool() == false)
    #expect(descriptor.getProperty("writable").getBool() == false)
  }

  // MARK: - Lazy properties

  @Test
  func `defineLazyProperty creates the value on the first read only`() throws {
    let object = runtime.createObject()
    object.defineLazyProperty("value") { _, runtime in
      try runtime.eval("++globalThis.calls")
    }
    runtime.global().setProperty("obj", object)
    try runtime.eval("globalThis.calls = 0")

    #expect(try runtime.eval("Object.keys(obj).join()").getString() == "value")
    #expect(try runtime.eval("calls").getInt() == 0)
    #expect(try runtime.eval("obj.value").getInt() == 1)
    #expect(try runtime.eval("obj.value").getInt() == 1)
    #expect(try runtime.eval("calls").getInt() == 1)
  }

  @Test
  func `defineLazyProperty replaces the getter with a read-only data property`() throws {
    let object = runtime.createObject()
    object.defineLazyProperty("value") { _, _ in
      "lazy"
    }
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("typeof Object.getOwnPropertyDescriptor(obj, 'value').get").getString() == "function")
    #expect(try runtime.eval("obj.value").getString() == "lazy")

    let descriptor = try runtime.eval("Object.getOwnPropertyDescriptor(obj, 'value')").getObject()
    #expect(descriptor.getProperty("value").getString() == "lazy")
    #expect(descriptor.getProperty("writable").getBool() == false)
    #expect(descriptor.getProperty("enumerable").getBool() == true)
    #expect(descriptor.getProperty("configurable").getBool() == true)
  }

  @Test
  func `defineLazyProperty defines a non-enumerable property`() throws {
    let object = runtime.createObject()
    object.defineLazyProperty("hidden", options: [.configurable]) { _, _ in
      1
    }
    runtime.global().setProperty("obj", object)

    #expect(try runtime.eval("Object.keys(obj).length").getInt() == 0)
    #expect(try runtime.eval("obj.hidden").getInt() == 1)
    #expect(try runtime.eval("Object.keys(obj).length").getInt() == 0)
  }

  @Test
  func `defineLazyProperty makes the data property non-configurable`() throws {
    let object = runtime.createObject()
    object.defineLazyProperty("value", options: [.enumerable]) { _, _ in
      1
    }
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("Object.getOwnPropertyDescriptor(obj, 'value').configurable").getBool() == true)
    #expect(try runtime.eval("obj.value").getInt() == 1)

    let descriptor = try runtime.eval("Object.getOwnPropertyDescriptor(obj, 'value')").getObject()
    #expect(descriptor.getProperty("value").getInt() == 1)
    #expect(descriptor.getProperty("writable").getBool() == false)
    #expect(descriptor.getProperty("enumerable").getBool() == true)
    #expect(descriptor.getProperty("configurable").getBool() == false)
    #expect(try runtime.eval("delete obj.value").getBool() == false)
    #expect(try runtime.eval("obj.value").getInt() == 1)
  }

  @Test
  func `defineLazyProperty calls the factory again after it throws`() throws {
    let object = runtime.createObject()
    object.defineLazyProperty("value") { _, runtime in
      try runtime.eval("if (++globalThis.calls === 1) throw new Error('first read'); globalThis.calls")
    }
    runtime.global().setProperty("obj", object)
    try runtime.eval("globalThis.calls = 0")

    #expect(throws: (any Error).self) {
      try runtime.eval("obj.value")
    }
    #expect(try runtime.eval("obj.value").getInt() == 2)
    #expect(try runtime.eval("obj.value").getInt() == 2)
  }

  @Test
  func `defineLazyProperty passes the object that the property is read from`() throws {
    let prototype = runtime.createObject()
    prototype.defineLazyProperty("size", options: [.enumerable]) {
      (this: borrowing JavaScriptBorrowedValue, runtime: borrowing JavaScriptRuntime) -> Int in
      let state = try this.asObject(in: runtime).getNativeState(as: SizeNativeState.self)
      return try #require(state).size
    }
    runtime.global().setProperty("proto", prototype)
    try runtime.eval("globalThis.first = Object.create(proto)").getObject().setNativeState(SizeNativeState(size: 1))
    try runtime.eval("globalThis.second = Object.create(proto)").getObject().setNativeState(SizeNativeState(size: 2))

    #expect(try runtime.eval("first.size").getInt() == 1)
    #expect(try runtime.eval("second.size").getInt() == 2)
    #expect(try runtime.eval("Object.getOwnPropertyDescriptor(first, 'size').value").getInt() == 1)
    #expect(try runtime.eval("Object.getOwnPropertyDescriptor(second, 'size').value").getInt() == 2)
    #expect(try runtime.eval("typeof Object.getOwnPropertyDescriptor(proto, 'size').get").getString() == "function")
  }

  @Test
  func `defineLazyProperty takes a factory that returns an encoded value`() throws {
    final class Owner {
      let info: [String: Any] = ["name": "cache"]

      @JavaScriptActor
      func install(on object: borrowing JavaScriptObject) {
        object.defineLazyProperty("info", options: [.enumerable]) {
          [self] (this: borrowing JavaScriptBorrowedValue, runtime: borrowing JavaScriptRuntime) -> JavaScriptValue in
          try JavaScriptValue.encodeAnyDictionary(self.info, in: runtime)
        }
      }
    }
    let object = runtime.createObject()
    Owner().install(on: object)
    runtime.global().setProperty("obj", object)

    #expect(try runtime.eval("obj.info.name").getString() == "cache")
    #expect(try runtime.eval("Object.getOwnPropertyDescriptor(obj, 'info').value === obj.info").getBool() == true)
  }

  @Test
  func `defineLazyProperty defines a property under a well-known symbol`() throws {
    let object = runtime.createObject()
    try object.defineLazyProperty(symbol: .wellKnown(.toStringTag)) { _, _ in
      "Cache"
    }
    runtime.global().setProperty("obj", object)
    #expect(
      try runtime.eval("typeof Object.getOwnPropertyDescriptor(obj, Symbol.toStringTag).get").getString() == "function"
    )
    #expect(try runtime.eval("String(obj)").getString() == "[object Cache]")

    let descriptor = try runtime.eval("Object.getOwnPropertyDescriptor(obj, Symbol.toStringTag)").getObject()
    #expect(descriptor.getProperty("value").getString() == "Cache")
    #expect(descriptor.getProperty("writable").getBool() == false)
    #expect(descriptor.getProperty("enumerable").getBool() == true)
    #expect(descriptor.getProperty("configurable").getBool() == true)
    #expect(try runtime.eval("Reflect.ownKeys(obj).length").getInt() == 1)
  }

  @Test
  func `defineLazyProperty defines a property under a registered symbol`() throws {
    let object = runtime.createObject()
    try object.defineLazyProperty(symbol: "app.id", options: []) { _, runtime in
      try runtime.eval("++globalThis.calls")
    }
    runtime.global().setProperty("obj", object)
    try runtime.eval("globalThis.calls = 0")

    #expect(try runtime.eval("Object.getOwnPropertySymbols(obj).length").getInt() == 1)
    #expect(try runtime.eval("obj[Symbol.for('app.id')]").getInt() == 1)
    #expect(try runtime.eval("obj[Symbol.for('app.id')]").getInt() == 1)
    #expect(try runtime.eval("calls").getInt() == 1)

    let descriptor = try runtime.eval("Object.getOwnPropertyDescriptor(obj, Symbol.for('app.id'))").getObject()
    #expect(descriptor.getProperty("value").getInt() == 1)
    #expect(descriptor.getProperty("writable").getBool() == false)
    #expect(descriptor.getProperty("enumerable").getBool() == false)
    #expect(descriptor.getProperty("configurable").getBool() == false)
    #expect(try runtime.eval("Reflect.ownKeys(obj).length").getInt() == 1)
  }

  @Test
  func `getPropertyAsFunction finds a non-ASCII name`() throws {
    let object = try runtime.eval("({ 'zażółć': () => 'gęślą jaźń' })").getObject()
    let function = try object.getPropertyAsFunction("zażółć")
    #expect(try function.call().getString() == "gęślą jaźń")
  }

  // MARK: - Property Access Tests

  @Suite("Property Access")
  struct PropertyAccessTests {
    let runtime = JavaScriptRuntime()

    @Test
    func `get undefined property returns undefined`() {
      let object = JavaScriptObject(runtime)
      let value = object.getProperty("nonexistent")
      #expect(value.isUndefined() == true)
    }

    @Test
    func `get built-in property`() {
      let object = JavaScriptObject(runtime)
      let toString = object.getProperty("toString")
      #expect(toString.isFunction() == true)
    }

    @Test
    func `has property initially returns false`() {
      let object = JavaScriptObject(runtime)
      #expect(object.hasProperty("test") == false)
    }

    @Test
    func `has property returns true for built-in`() {
      let object = JavaScriptObject(runtime)
      #expect(object.hasProperty("toString") == true)
      #expect(object.hasProperty("constructor") == true)
    }

    @Test
    func `get property names`() {
      let object = JavaScriptObject(runtime)
      object.setProperty("name", value: "John")
      object.setProperty("age", value: 30.0)
      let names = object.getPropertyNames()
      #expect(names.contains("name") == true)
      #expect(names.contains("age") == true)
    }

    @Test
    func `get property names excludes non-enumerable`() throws {
      let object = JavaScriptObject(runtime)
      object.setProperty("visible", value: "yes")
      object.defineProperty("hidden", descriptor: .init(enumerable: false, value: JavaScriptValue(runtime, "no")))
      let names = object.getPropertyNames()
      #expect(names.contains("visible") == true)
      #expect(names.contains("hidden") == false)
    }

    @Test
    func `get property as object`() throws {
      let object = JavaScriptObject(runtime)
      let nested = JavaScriptObject(runtime)
      nested.setProperty("inner", value: "value")
      object.setProperty("nested", nested)
      let retrieved = try object.getPropertyAsObject("nested")
      #expect(retrieved.getProperty("inner").getString() == "value")
    }

    @Test
    func `get property as object throws when property is not an object`() {
      let object = JavaScriptObject(runtime)
      object.setProperty("notAnObject", value: 42)

      #expect(throws: Error.self) {
        _ = try object.getPropertyAsObject("notAnObject")
      }
    }

    @Test
    @JavaScriptActor
    func `get property as function`() throws {
      let object = JavaScriptObject(runtime)
      let result = try runtime.eval("(function(x) { return x * 2; })")
      object.setProperty("double", value: result)
      let fn = try object.getPropertyAsFunction("double")
      let callResult = try fn.call(arguments: 21)
      #expect(callResult.getInt() == 42)
    }
  }

  // MARK: - Subscript Tests

  @Suite("Subscript")
  @JavaScriptActor
  struct SubscriptTests {
    let runtime = JavaScriptRuntime()

    @Test
    func `subscript with single key`() throws {
      let obj = try runtime.eval("({ name: 'Alice' })")
      let jsObject = obj.getObject()
      #expect(jsObject["name"].getString() == "Alice")
    }

    @Test
    func `subscript with two nested keys`() throws {
      let obj = try runtime.eval("({ user: { name: 'Bob' } })")
      let jsObject = obj.getObject()
      #expect(jsObject["user", "name"].getString() == "Bob")
    }

    @Test
    func `subscript with three nested keys`() throws {
      let obj = try runtime.eval("({ data: { user: { age: 25 } } })")
      let jsObject = obj.getObject()
      #expect(jsObject["data", "user", "age"].getInt() == 25)
    }

    @Test
    func `subscript on manually created object`() {
      let root = runtime.createObject()
      let nested = runtime.createObject()
      nested.setProperty("value", value: 42.0)
      root.setProperty("nested", nested)
      #expect(root["nested", "value"].getInt() == 42)
    }

    @Test
    func `subscript returns undefined for non-existent property`() throws {
      let obj = try runtime.eval("({ a: 1 })")
      let jsObject = obj.getObject()
      #expect(jsObject["nonexistent"].isUndefined() == true)
    }

    @Test
    func `nested subscript with mixed types`() throws {
      let obj = try runtime.eval("({ settings: { enabled: true, count: 10 } })")
      let jsObject = obj.getObject()
      #expect(jsObject["settings", "enabled"].getBool() == true)
      #expect(jsObject["settings", "count"].getInt() == 10)
    }
  }

  // MARK: - Property modification tests

  @Suite("Property modification")
  struct PropertyModificationTests {
    let runtime = JavaScriptRuntime()

    @Test
    func `set property with bool`() {
      let object = JavaScriptObject(runtime)
      object.setProperty("isActive", value: true)
      #expect(object.getProperty("isActive").getBool() == true)
      object.setProperty("isActive", value: false)
      #expect(object.getProperty("isActive").getBool() == false)
    }

    @Test
    func `set property with double`() {
      let object = JavaScriptObject(runtime)
      object.setProperty("pi", value: 3.14159)
      #expect(object.getProperty("pi").getDouble() == 3.14159)
    }

    @Test
    func `set property with non-ASCII string`() {
      let object = JavaScriptObject(runtime)
      object.setProperty("greeting", value: "żółć 世界 🎉")
      #expect(object.getProperty("greeting").getString() == "żółć 世界 🎉")
    }

    @Test
    func `set property with empty string`() {
      let object = JavaScriptObject(runtime)
      object.setProperty("empty", value: "")
      #expect(object.getProperty("empty").getString() == "")
    }

    @Test
    func `set property with JavaScriptValue`() {
      let object = JavaScriptObject(runtime)
      let value = JavaScriptValue(runtime, "hello")
      object.setProperty("message", value: value)
      #expect(object.getProperty("message").getString() == "hello")
    }

    @Test
    func `set property by PropNameID with JavaScriptValue`() {
      let object = JavaScriptObject(runtime)
      let propName = JavaScriptPropNameID(runtime, string: "café")
      object.setProperty(propName, value: JavaScriptValue(runtime, "hello"))
      #expect(object.getProperty("café").getString() == "hello")
      object.setProperty(propName, value: JavaScriptValue(runtime, "again"))
      #expect(object.getProperty(propName).getString() == "again")
    }

    @Test
    func `set property with string`() {
      let object = JavaScriptObject(runtime)
      object.setProperty("name", value: "Alice")
      #expect(object.getProperty("name").getString() == "Alice")
    }

    @Test
    func `set property with object`() throws {
      let object = JavaScriptObject(runtime)
      let nested = JavaScriptObject(runtime)
      nested.setProperty("value", value: 42.0)
      object.setProperty("nested", nested)
      #expect(try object.getPropertyAsObject("nested").getProperty("value").getInt() == 42)
    }

    @Test
    @JavaScriptActor
    func `set property with sync function closure`() throws {
      let object = JavaScriptObject(runtime)
      object.setProperty("double") { _, arguments, result, runtime in
        result.emplace(JavaScriptValue(runtime, arguments[0].getInt() * 2))
      }
      let fn = try object.getPropertyAsFunction("double")
      #expect(try fn.call(arguments: 21).getInt() == 42)
    }

    @Test
    @JavaScriptActor
    func `set property with async function closure`() async throws {
      try await TestRuntimeScheduler().makeRuntime().run { runtime in
        let object = JavaScriptObject(runtime)
        object.setProperty("addAsync") { this, arguments, _ in
          let sum = arguments[0].getInt() + arguments[1].getInt()
          return { runtime in
            return JavaScriptValue(runtime, sum)
          }
        }
        let fn = try object.getPropertyAsFunction("addAsync")
        let result = try await fn.call(arguments: 20, 22).getPromise().await()
        #expect(result.getInt() == 42)
      }
    }

    @Test
    func `delete property`() {
      let object = JavaScriptObject(runtime)
      object.setProperty("temp", value: true)
      #expect(object.hasProperty("temp") == true)
      object.deleteProperty("temp")
      #expect(object.hasProperty("temp") == false)
    }

    @Test
    func `delete non-existent property does not error`() {
      let object = JavaScriptObject(runtime)
      object.deleteProperty("nonexistent")
      #expect(object.hasProperty("nonexistent") == false)
    }
  }

  // MARK: - PropertyDescriptor tests

  @Suite("PropertyDescriptor")
  struct PropertyDescriptorTests {
    let runtime = JavaScriptRuntime()

    @Test
    func `define property with default descriptor`() {
      let object = JavaScriptObject(runtime)
      object.defineProperty("test", descriptor: .init(value: JavaScriptValue(runtime, true)))
      #expect(object.hasProperty("test") == true)
      #expect(object.getProperty("test").getBool() == true)
      #expect(object.getPropertyNames().contains("test") == false) // non-enumerable by default
    }

    @Test
    func `define writable property`() {
      let object = JavaScriptObject(runtime)
      object.defineProperty("count", descriptor: .init(writable: true, value: JavaScriptValue(runtime, 0)))
      object.setProperty("count", value: 10.0)
      #expect(object.getProperty("count").getInt() == 10)
    }

    @Test
    func `define enumerable property`() {
      let object = JavaScriptObject(runtime)
      object.defineProperty("visible", descriptor: .init(enumerable: true, value: JavaScriptValue(runtime, "yes")))
      #expect(object.getPropertyNames().contains("visible") == true)
    }

    @Test
    func `define configurable property`() {
      let object = JavaScriptObject(runtime)
      object.defineProperty("test", descriptor: .init(configurable: true, value: JavaScriptValue(runtime, 1)))
      // Should be able to redefine
      object.defineProperty("test", descriptor: .init(enumerable: true, value: JavaScriptValue(runtime, 2)))
      #expect(object.getProperty("test").getInt() == 2)
    }

    @Test
    func `define property with value using convenience method`() {
      let object = JavaScriptObject(runtime)
      object.defineProperty("name", value: "Bob", options: [.enumerable, .writable])
      #expect(object.getProperty("name").getString() == "Bob")
      #expect(object.getPropertyNames().contains("name") == true)
      object.setProperty("name", value: "Alice")
      #expect(object.getProperty("name").getString() == "Alice")
    }

    @Test
    func `define property with all options`() {
      let object = JavaScriptObject(runtime)
      object.defineProperty("fullAccess", value: 100, options: [.configurable, .enumerable, .writable])

      #expect(object.getProperty("fullAccess").getInt() == 100)
      #expect(object.getPropertyNames().contains("fullAccess") == true)

      // Can modify
      object.setProperty("fullAccess", value: 200.0)
      #expect(object.getProperty("fullAccess").getInt() == 200)

      // Can reconfigure
      object.defineProperty("fullAccess", descriptor: .init(value: JavaScriptValue(runtime, 300)))
      #expect(object.getProperty("fullAccess").getInt() == 300)
    }
  }

  // MARK: - Type checking tests

  @Suite("Type checking")
  struct TypeCheckingTests {
    let runtime = JavaScriptRuntime()

    @Test
    @JavaScriptActor
    func `isArray returns true for arrays`() throws {
      let arrayValue = try runtime.eval("[1, 2, 3]")
      let arrayObject = arrayValue.getObject()
      #expect(arrayObject.isArray() == true)
    }

    @Test
    func `isArray returns false for plain objects`() {
      let object = JavaScriptObject(runtime)
      #expect(object.isArray() == false)
    }

    @Test
    @JavaScriptActor
    func `isFunction returns true for functions`() throws {
      let fnValue = try runtime.eval("(function() {})")
      let fnObject = fnValue.getObject()
      #expect(fnObject.isFunction() == true)
    }

    @Test
    func `isFunction returns false for plain objects`() {
      let object = JavaScriptObject(runtime)
      #expect(object.isFunction() == false)
    }

    @Test
    @JavaScriptActor
    func `isArrayBuffer returns true for ArrayBuffer`() throws {
      let bufferValue = try runtime.eval("new ArrayBuffer(16)")
      let bufferObject = bufferValue.getObject()
      #expect(bufferObject.isArrayBuffer() == true)
    }

    @Test
    func `isArrayBuffer returns false for plain objects`() {
      let object = JavaScriptObject(runtime)
      #expect(object.isArrayBuffer() == false)
    }
  }

  // MARK: - Prototype tests

  @Suite("Prototype")
  struct PrototypeTests {
    let runtime = JavaScriptRuntime()

    @Test
    func `get prototype of plain object`() {
      let object = JavaScriptObject(runtime)
      let prototype = object.getPrototype()
      #expect(prototype.isObject() == true)
    }

    @Test
    func `set prototype`() throws {
      let object = JavaScriptObject(runtime)
      let proto = JavaScriptObject(runtime)
      proto.setProperty("protoMethod", value: "exists")
      object.setPrototype(proto.asValue())
      // Should inherit property from prototype
      #expect(object.hasProperty("protoMethod") == true)
      #expect(object.getProperty("protoMethod").getString() == "exists")
    }

    @Test
    @JavaScriptActor
    func `instanceOf with constructor`() throws {
      let arrayInstance = try runtime.eval("[1, 2, 3]")
      let arrayConstructor = try runtime.eval("Array")
      let arrayObject = arrayInstance.getObject()
      #expect(arrayObject.instanceOf(arrayConstructor) == true)
    }

    @Test
    @JavaScriptActor
    func `instanceOf with function`() throws {
      let constructor = try runtime.eval("MyClass = function() {}")
      let instance = try runtime.eval("new MyClass()")
      let instanceObject = instance.getObject()
      let constructorFn = constructor.getFunction()
      #expect(instanceObject.instanceOf(constructorFn) == true)
    }

    @Test
    @JavaScriptActor
    func `instanceOf returns false for non-instance`() throws {
      let plainObject = JavaScriptObject(runtime)
      let arrayConstructor = try runtime.eval("Array")
      #expect(plainObject.instanceOf(arrayConstructor) == false)
    }
  }

  // MARK: - Function calling tests

  @Suite("Function calling")
  struct FunctionCallingTests {
    let runtime = JavaScriptRuntime()

    @Test
    @JavaScriptActor
    func `call function on object`() throws {
      let obj = try runtime.eval("({ double(x) { return x * 2; } })")
      let jsObject = obj.getObject()
      let result = try jsObject.callFunction("double", arguments: 21)
      #expect(result.getInt() == 42)
    }

    @Test
    @JavaScriptActor
    func `call function with multiple arguments`() throws {
      let obj = try runtime.eval("({ add(a, b, c) { return a + b + c; } })")
      let jsObject = obj.getObject()
      let result = try jsObject.callFunction("add", arguments: 10, 20, 30)
      #expect(result.getInt() == 60)
    }

    @Test
    @JavaScriptActor
    func `call function with no arguments`() throws {
      let obj = try runtime.eval("({ getValue() { return 42; } })")
      let jsObject = obj.getObject()
      let result = try jsObject.callFunction("getValue")
      #expect(result.getInt() == 42)
    }

    @Test
    @JavaScriptActor
    func `call function that throws error`() throws {
      let obj = try runtime.eval("({ throwError() { throw new Error('test error'); } })")
      let jsObject = obj.getObject()

      #expect(throws: Error.self) {
        try jsObject.callFunction("throwError")
      }
    }
  }

  // MARK: - PropertyOptions tests

  @Suite("PropertyOptions")
  struct PropertyOptionsTests {
    @Test
    func `PropertyOptions option set`() {
      let options: JavaScriptObject.PropertyOptions = [.configurable, .enumerable]
      #expect(options.contains(.configurable) == true)
      #expect(options.contains(.enumerable) == true)
      #expect(options.contains(.writable) == false)
    }

    @Test
    func `PropertyOptions all options`() {
      let options: JavaScriptObject.PropertyOptions = [.configurable, .enumerable, .writable]
      #expect(options.contains(.configurable) == true)
      #expect(options.contains(.enumerable) == true)
      #expect(options.contains(.writable) == true)
    }

    @Test
    func `PropertyOptions empty`() {
      let options: JavaScriptObject.PropertyOptions = []
      #expect(options.contains(.configurable) == false)
      #expect(options.contains(.enumerable) == false)
      #expect(options.contains(.writable) == false)
    }
  }

  // MARK: - PropertyDescriptor tests

  @Suite("PropertyDescriptor")
  struct PropertyDescriptorStructTests {
    let runtime = JavaScriptRuntime()

    @Test
    func `PropertyDescriptor default initialization`() {
      let descriptor = JavaScriptObject.PropertyDescriptor()
      let object = descriptor.toObject(runtime)
      // With default values, all boolean properties should be false/absent
      #expect(object.hasProperty("configurable") == false)
      #expect(object.hasProperty("enumerable") == false)
      #expect(object.hasProperty("writable") == false)
      #expect(object.hasProperty("value") == false)
    }

    @Test
    func `PropertyDescriptor with all properties`() {
      let value = JavaScriptValue(runtime, "test")
      let descriptor = JavaScriptObject.PropertyDescriptor(
        configurable: true,
        enumerable: true,
        writable: true,
        value: value
      )
      let object = descriptor.toObject(runtime)
      #expect(object.hasProperty("configurable") == true)
      #expect(object.getProperty("configurable").getBool() == true)
      #expect(object.hasProperty("enumerable") == true)
      #expect(object.getProperty("enumerable").getBool() == true)
      #expect(object.hasProperty("writable") == true)
      #expect(object.getProperty("writable").getBool() == true)
      #expect(object.hasProperty("value") == true)
      #expect(object.getProperty("value").getString() == "test")
    }

    @Test
    func `PropertyDescriptor to object conversion`() {
      let descriptor = JavaScriptObject.PropertyDescriptor(
        configurable: false,
        enumerable: true,
        writable: false,
        value: JavaScriptValue(runtime, 42)
      )
      let object = descriptor.toObject(runtime)
      #expect(object.getProperty("enumerable").getBool() == true)
      #expect(object.getProperty("value").getInt() == 42)
    }
  }

  // MARK: - Memory pressure

  @Test
  func `set external memory pressure ignores an amount that the runtime rejects`() {
    let object = runtime.createObject()
    object.setExternalMemoryPressure(Int(UInt32.max) + 1)
  }

  // MARK: - JavaScriptCodable

  @Test
  func `decodes and encodes as JavaScriptCodable`() throws {
    let value = try runtime.eval("({ answer: 42 })")
    let object = try JavaScriptObject.decode(value, in: runtime)
    #expect(object.getProperty("answer").getInt() == 42)
    let encoded = try JavaScriptObject.encode(object, in: runtime)
    #expect(encoded.getObject().getProperty("answer").getInt() == 42)
  }

  @Test
  func `decodes from a borrowed value`() throws {
    let buffer = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
    buffer.emplace(try runtime.eval("({ answer: 42 })"), at: 0)
    try buffer.emplace(42, at: 1, in: runtime)
    let object = try JavaScriptObject.decode(buffer.borrowedValue(at: 0), in: runtime)
    #expect(object.getProperty("answer").getInt() == 42)
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try JavaScriptObject.decode(buffer.borrowedValue(at: 1), in: runtime)
    }
  }

  @Test
  func `decoding rejects a value that is not an object`() throws {
    let value = try runtime.eval("42")
    #expect(throws: JavaScriptValue.TypeError.self) {
      _ = try JavaScriptObject.decode(value, in: runtime)
    }
  }

  // MARK: - Setting properties through a slot

  @Test
  func `setProperty encodes primitives straight into the property`() throws {
    let object = runtime.createObject()
    let name = JavaScriptPropNameID(runtime, string: "count")
    try object.setProperty(name, encoding: 42)
    try object.setProperty("label", encoding: "café")
    try object.setProperty("enabled", encoding: true)
    try object.setProperty("missing", encoding: Int?.none)
    #expect(object.getProperty("count").getInt() == 42)
    #expect(object.getProperty("label").getString() == "café")
    #expect(object.getProperty("enabled").getBool() == true)
    #expect(object.getProperty("missing").isNull() == true)
  }

  @Test
  func `setProperty encodes a type without a slot override`() throws {
    let object = runtime.createObject()
    try object.setProperty("values", encoding: ["a": 1])
    #expect(object.getProperty("values").getObject().getProperty("a").getInt() == 1)
  }

  @Test
  func `setProperty leaves the property unset when the encode throws`() throws {
    let object = runtime.createObject()
    #expect(throws: UnsafeIntegerException.self) {
      try object.setProperty("big", encoding: Int.max)
    }
    #expect(object.hasProperty("big") == false)
  }

  @Test
  func `slot takes an array without a clone`() throws {
    let object = runtime.createObject()
    try object.setProperty("pair", encoding: ArrayEncodedPair(first: 3, second: 4))
    let pair = object.getProperty("pair").getArray()
    #expect(pair.length == 2)
    #expect(try pair.getValue(at: 1).getInt() == 4)
  }

  @Test
  func `slot takes an object without a clone`() throws {
    let array = try [ObjectEncodedPoint].encode([ObjectEncodedPoint(x: 1), ObjectEncodedPoint(x: 2)], in: runtime)
      .getArray()
    #expect(array.length == 2)
    #expect(try array.getValue(at: 1).getObject().getProperty("x").getInt() == 2)
  }

  // MARK: - Properties with symbol keys

  @Test
  func `setProperty with a symbol installs a function named after the symbol`() throws {
    let object = runtime.createObject()
    object.setProperty(try JavaScriptSymbol.wellKnown(runtime, .iterator)) {
      (
        this: borrowing JavaScriptBorrowedValue,
        arguments: consuming JavaScriptValuesBuffer,
        result: borrowing JavaScriptValue.Slot,
        runtime: borrowing JavaScriptRuntime
      ) in
      result.emplace(number: 42)
    }
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("obj[Symbol.iterator]()").getInt() == 42)
    #expect(try runtime.eval("obj[Symbol.iterator].name").getString() == "[Symbol.iterator]")
    #expect(try runtime.eval("Object.keys(obj).length").getInt() == 0)
  }

  @Test
  func `setProperty with a registered symbol and a result slot closure`() throws {
    let object = runtime.createObject()
    object.setProperty(try JavaScriptSymbol.for(runtime, "app.greet")) {
      (
        this: borrowing JavaScriptBorrowedValue,
        arguments: consuming JavaScriptValuesBuffer,
        result: borrowing JavaScriptValue.Slot,
        runtime: borrowing JavaScriptRuntime
      ) in
      let name = try String.decode(arguments.borrowedValue(at: 0), in: runtime)
      try String.encode("hello \(name)", into: result, in: runtime)
    }
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("obj[Symbol.for('app.greet')]('café')").getString() == "hello café")
    #expect(try runtime.eval("obj[Symbol.for('app.greet')].name").getString() == "[app.greet]")
  }

  @Test
  func `defineProperty with a symbol and a descriptor object defines an accessor`() throws {
    let object = runtime.createObject()
    let descriptor = runtime.createObject()
    descriptor.setProperty("get") { _, _, result, runtime in
      result.emplace(JavaScriptValue(runtime, "Cache"))
    }
    object.defineProperty(try JavaScriptSymbol.wellKnown(runtime, .toStringTag), descriptor: descriptor)
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("String(obj)").getString() == "[object Cache]")
  }

  @Test
  func `defineProperty with a symbol shadows a read-only inherited property`() throws {
    // `Function.prototype[Symbol.hasInstance]` is read-only, so an assignment can't shadow it.
    let function = try runtime.eval("(function Cache() {})").getObject()
    function.defineProperty(
      try JavaScriptSymbol.wellKnown(runtime, .hasInstance),
      descriptor: .init(configurable: true, writable: true)
    )
    function.setProperty(try JavaScriptSymbol.wellKnown(runtime, .hasInstance)) {
      (
        this: borrowing JavaScriptBorrowedValue,
        arguments: consuming JavaScriptValuesBuffer,
        result: borrowing JavaScriptValue.Slot,
        runtime: borrowing JavaScriptRuntime
      ) in
      result.emplace(bool: true)
    }
    runtime.global().setProperty("Cache", function)
    #expect(try runtime.eval("({}) instanceof Cache").getBool() == true)
  }

  @Test
  func `defineProperty with a symbol and a value applies the options`() throws {
    let object = runtime.createObject()
    object.defineProperty(try JavaScriptSymbol.for(runtime, "app.id"), value: 1, options: [.enumerable])
    object.defineProperty(try JavaScriptSymbol.for(runtime, "app.id"), value: 2)
    runtime.global().setProperty("obj", object)
    let descriptor = try runtime.eval("Object.getOwnPropertyDescriptor(obj, Symbol.for('app.id'))").getObject()
    #expect(descriptor.getProperty("value").getInt() == 1)
    #expect(descriptor.getProperty("enumerable").getBool() == true)
    #expect(descriptor.getProperty("writable").getBool() == false)
    #expect(descriptor.getProperty("configurable").getBool() == false)
  }

  @Test
  func `defineProperty with a symbol leaves a frozen object unchanged`() throws {
    let object = try runtime.eval("Object.freeze({})").getObject()
    object.defineProperty(try JavaScriptSymbol.wellKnown(runtime, .toStringTag), value: "Cache")
    runtime.global().setProperty("obj", object)
    #expect(try runtime.eval("Object.getOwnPropertySymbols(obj).length").getInt() == 0)
  }
}

/// Encodes as an array, moving it into the slot with `emplace(_:)`.
private struct ArrayEncodedPair: JavaScriptEncodable {
  let first: Int
  let second: Int

  static func encode(_ value: ArrayEncodedPair, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    return try [Int].encode([value.first, value.second], in: runtime)
  }

  static func encode(
    _ value: ArrayEncodedPair,
    into slot: borrowing JavaScriptValue.Slot,
    in runtime: borrowing JavaScriptRuntime
  ) throws {
    let array = runtime.createArray(length: 2)
    try array.set(value: value.first, at: 0)
    try array.set(value: value.second, at: 1)
    slot.emplace(array)
  }
}

private final class SizeNativeState: JavaScriptNativeState {
  let size: Int

  init(size: Int) {
    self.size = size
    super.init()
  }
}

/// Encodes as an object, moving it into the slot with `emplace(_:)`.
private struct ObjectEncodedPoint: JavaScriptEncodable {
  let x: Int

  static func encode(_ value: ObjectEncodedPoint, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    let object = runtime.createObject()
    try object.setProperty("x", encoding: value.x)
    return object.takeValue()
  }

  static func encode(
    _ value: ObjectEncodedPoint,
    into slot: borrowing JavaScriptValue.Slot,
    in runtime: borrowing JavaScriptRuntime
  ) throws {
    let object = runtime.createObject()
    try object.setProperty("x", encoding: value.x)
    slot.emplace(object)
  }
}
