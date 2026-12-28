// Copyright 2024-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Testing

@testable import ExpoModulesCore

// MARK: - Test shared object and module

@Record
private struct MacroPoint {
  var x: Int = 0
  var y: Int = 0
}

@SharedObject(.availableInWorklets)
private final class MacroCounter: SharedObject {
  private var value: Int

  @JS
  init(value: Int) {
    self.value = value
  }

  @JS
  func increment(by amount: Int) -> Int {
    value += amount
    return value
  }

  @JS
  var current: Int {
    return value
  }

  @JS(.cached)
  var initial: Int {
    return value
  }

  // A settable stored property.
  @JS
  var label: String = ""

  // A `Record` argument and return.
  @JS
  func shift(by point: MacroPoint) -> MacroPoint {
    value += point.x + point.y
    return MacroPoint(x: point.x, y: value)
  }

  // A value-returning method with an omittable trailing optional, plus an optional return: omitting
  // the argument (or passing a negative limit) returns `nil`. Exercises the arity-branched `switch`
  // codegen for a value-returning method.
  @JS
  func clamp(to limit: Int? = nil) -> Int? {
    guard let limit, limit >= 0 else {
      return nil
    }
    value = min(value, limit)
    return value
  }

  // A `SharedObject` argument and return.
  @JS
  func added(to other: MacroCounter) -> MacroCounter {
    return MacroCounter(value: value + other.current)
  }

  // A throwing member.
  @JS
  func validate() throws {
    throw TestCodedException()
  }

  // Static members, bound onto the constructor.
  @JS
  static func make(value: Int) -> MacroCounter {
    return MacroCounter(value: value)
  }

  @JS
  @JavaScriptActor
  static func makeLater(value: Int) async throws -> Int {
    return value
  }

  @JS
  static var maximum: Int {
    return 100
  }

  // Shares its JS name with the instance property `current`.
  @JS
  static var current: String {
    return "static"
  }
}

@SharedObject("RenamedCounter")
private final class MacroNamedCounter: SharedObject {
  @JS
  init(label: String) {}

  @JS
  func ping() -> String {
    return "pong"
  }
}

/// Exposes `@JS` members but no `@JS init`, and the module registers it with no DSL
/// `Constructor`, so nothing can build its native instance from JavaScript.
@SharedObject
private final class MacroUnconstructableCounter: SharedObject {
  @JS
  func ping() -> String {
    return "pong"
  }
}

/// Binds members under symbols with `@JS(symbol:)`.
@SharedObject
private final class MacroSymbolList: SharedObject {
  private let items: [Int]

  @JS
  init(items: [Int]) {
    self.items = items
  }

  // Makes an instance iterable with `for...of` and spread.
  @JS(symbol: .iterator)
  func makeIterator(in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    let array = try [Int].encode(items, in: runtime)
    return try array.getObject().callFunction("values")
  }

  @JS(symbol: .toStringTag)
  var tag: String {
    return "SymbolList(\(items.count))"
  }

  @JS(symbol: "macro.count")
  var count: Int {
    return items.count
  }

  @JS(symbol: "macro.first", .cached)
  var first: Int {
    return items.first ?? -1
  }

  // Shares its text with the symbol above, but a name never collides with a symbol.
  @JS
  func iterator() -> String {
    return "named"
  }

  // `Function.prototype[Symbol.hasInstance]` is read-only, so this binding replaces an inherited
  // read-only property.
  @JS(symbol: .hasInstance)
  static func hasInstance(_ value: borrowing JavaScriptValue) -> Bool {
    return value.isNumber()
  }
}

/// The superclass of `MacroChainLeaf`, which no module registers.
@SharedObject
private class MacroChainRoot: SharedObject {
  @JS
  func rootMethod() -> Int {
    return 1
  }
}

/// A class without the macro between two classes with it.
private class MacroChainMiddle: MacroChainRoot {}

@SharedObject
private final class MacroChainLeaf: MacroChainMiddle {
  private let value: Int

  @JS
  init(value: Int) {
    self.value = value
    super.init()
  }

  @JS
  func leafMethod() -> Int {
    return value
  }
}

/// A class with the `.availableInWorklets` option whose subclass doesn't have it. No module registers it.
@SharedObject(.availableInWorklets)
private class MacroWorkletRoot: SharedObject {
  @JS
  func rootMethod() -> Int {
    return 1
  }
}

/// A class with the macro, without the `.availableInWorklets` option, whose superclass has the option.
@SharedObject
private final class MacroWorkletLeaf: MacroWorkletRoot {
  @JS
  func leafMethod() -> Int {
    return 2
  }
}

@ExpoModule(
  classes: [
    MacroCounter.self, MacroNamedCounter.self, MacroUnconstructableCounter.self, MacroSymbolList.self,
    MacroChainLeaf.self,
  ])
private final class MacroSharedObjectModule: Module {}

@Suite("Macro shared object")
@JavaScriptActor
private struct MacroSharedObjectTests {
  let appContext: TestAppContext
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  init() {
    appContext = TestAppContext()
  }

  private func register(_ module: AnyModule) {
    // `name: nil` so module naming falls through to the macro-synthesized `_jsName`.
    appContext.moduleRegistry.register(module: module, name: nil)
  }

  // MARK: - Class exposure

  @Test
  func `class is exposed under the module by its name`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    #expect(try runtime.eval("typeof expo.modules.MacroSharedObjectModule.MacroCounter").asString() == "function")
  }

  @Test
  func `the class extends the class of its nearest superclass with the macro`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    try runtime.eval("leaf = new expo.modules.MacroSharedObjectModule.MacroChainLeaf(2)")

    #expect(try runtime.eval("leaf.rootMethod() + leaf.leafMethod()").asInt() == 3)
    #expect(try runtime.eval(
      "Object.getPrototypeOf(expo.modules.MacroSharedObjectModule.MacroChainLeaf).name"
    ).asString() == "MacroChainRoot")
    #expect(try !runtime.eval(
      "Object.prototype.hasOwnProperty.call(expo.modules.MacroSharedObjectModule.MacroChainLeaf.prototype, 'rootMethod')"
    ).asBool())
  }

  @Test
  func `class name honors the @SharedObject argument`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    #expect(try runtime.eval("typeof expo.modules.MacroSharedObjectModule.RenamedCounter").asString() == "function")
    #expect(try runtime.eval("'MacroNamedCounter' in expo.modules.MacroSharedObjectModule").asBool() == false)
  }

  @Test
  func `constructing onto a non-object throws`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let registrySizeBefore = appContext.sharedObjectRegistry.size
    let threw = try runtime.eval(
      """
      (() => {
        const Counter = expo.modules.MacroSharedObjectModule.MacroCounter;
        try {
          Counter.prototype.__native_constructor__.call(42, 1);
          return false;
        } catch (error) {
          return true;
        }
      })()
      """).asBool()
    #expect(threw)
    #expect(appContext.sharedObjectRegistry.size == registrySizeBefore)
  }

  @Test
  func `constructing onto a frozen object throws without registering`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let registrySizeBefore = appContext.sharedObjectRegistry.size
    let code = try runtime.eval(
      """
      (() => {
        const Counter = expo.modules.MacroSharedObjectModule.MacroCounter;
        try {
          Counter.call(Object.freeze(Object.create(Counter.prototype)), 1);
          return 'no error';
        } catch (error) {
          return error.code;
        }
      })()
      """).asString()
    #expect(code == "ERR_NATIVE_INSTANCE_NOT_ATTACHABLE")
    #expect(appContext.sharedObjectRegistry.size == registrySizeBefore)
  }

  @Test
  func `constructing onto a Proxy throws without registering`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let registrySizeBefore = appContext.sharedObjectRegistry.size
    let code = try runtime.eval(
      """
      (() => {
        const Counter = expo.modules.MacroSharedObjectModule.MacroCounter;
        try {
          Counter.call(new Proxy(Object.create(Counter.prototype), {}), 1);
          return 'no error';
        } catch (error) {
          return error.code;
        }
      })()
      """).asString()
    #expect(code == "ERR_NATIVE_INSTANCE_NOT_ATTACHABLE")
    #expect(appContext.sharedObjectRegistry.size == registrySizeBefore)
  }

  @Test
  func `Object.prototype.toString tags an instance with its class name`() throws {
    // React in development deep-compares props only when this returns `[object Object]`.
    register(MacroSharedObjectModule(appContext: appContext))
    let tag = try runtime.eval(
      """
      Object.prototype.toString.call(new expo.modules.MacroSharedObjectModule.MacroCounter(1))
      """)
    #expect(try tag.asString() == "[object MacroCounter]")
  }

  @Test
  func `Object.prototype.toString tags an instance of a JS subclass with the subclass name`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let tag = try runtime.eval(
      """
      class JSCounter extends expo.modules.MacroSharedObjectModule.MacroCounter {}
      Object.prototype.toString.call(new JSCounter(1))
      """)
    #expect(try tag.asString() == "[object JSCounter]")
  }

  // MARK: - Symbols

  @Test
  func `binds a @JS(symbol:) method under a well-known symbol`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      (() => {
        const list = new expo.modules.MacroSharedObjectModule.MacroSymbolList([1, 2, 3])
        return [[...list].join(','), list[Symbol.iterator].name, list.iterator()]
      })()
      """)
    let result = try value.asArray()
    #expect(try result[0].asString() == "1,2,3")
    #expect(try result[1].asString() == "[Symbol.iterator]")
    #expect(try result[2].asString() == "named")
  }

  @Test
  func `binds a @JS(symbol:) property under well-known and registered symbols`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      (() => {
        const list = new expo.modules.MacroSharedObjectModule.MacroSymbolList([1, 2])
        return [Object.prototype.toString.call(list), list[Symbol.for('macro.count')]]
      })()
      """)
    let result = try value.asArray()
    #expect(try result[0].asString() == "[object SymbolList(2)]")
    #expect(try result[1].asInt() == 2)
  }

  @Test
  func `stores the first value of a @JS(.cached) property under a symbol on the instance`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      (() => {
        const key = Symbol.for('macro.first')
        const list = new expo.modules.MacroSharedObjectModule.MacroSymbolList([7, 8])
        const first = list[key]
        const descriptor = Object.getOwnPropertyDescriptor(list, key)
        return [first, descriptor.value, descriptor.writable]
      })()
      """)
    let result = try value.asArray()
    #expect(try result[0].asInt() == 7)
    #expect(try result[1].asInt() == 7)
    #expect(try result[2].asBool() == false)
  }

  @Test
  func `binds a static @JS(symbol:) method over a read-only inherited one`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      [1 instanceof expo.modules.MacroSharedObjectModule.MacroSymbolList, 'a' instanceof expo.modules.MacroSharedObjectModule.MacroSymbolList]
      """)
    let result = try value.asArray()
    #expect(try result[0].asBool() == true)
    #expect(try result[1].asBool() == false)
  }

  // MARK: - Construction

  @Test
  func `constructing a class that cannot build its native instance throws`() throws {
    // Both construction paths are skipped for such a class, so without the throw JavaScript would
    // get an object with no native instance and fail later, at the first member access.
    register(MacroSharedObjectModule(appContext: appContext))
    let threw = try runtime.eval(
      """
      (() => {
        try {
          new expo.modules.MacroSharedObjectModule.MacroUnconstructableCounter()
          return false
        } catch (error) {
          return String(error).includes('MacroUnconstructableCounter')
        }
      })()
      """)
    #expect(try threw.asBool() == true)
  }

  @Test
  func `@JS init constructs the instance from JS arguments`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(7)
      object.current
      """)
    #expect(try value.asInt() == 7)
  }

  @Test
  func `an instance made with new reads its ID from the prototype getter`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    try runtime.eval("object = new expo.modules.MacroSharedObjectModule.MacroCounter(7)")
    let hasOwnId = try runtime.eval("Object.prototype.hasOwnProperty.call(object, '__expo_shared_object_id__')")
    #expect(try hasOwnId.asBool() == false)
    #expect(try runtime.eval("object.__expo_shared_object_id__").asInt() > 0)
  }

  // MARK: - @JS methods

  @Test
  func `binds a @JS method on the prototype, unwrapping the receiver`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(10)
      object.increment(5)
      """)
    #expect(try value.asInt() == 15)
  }

  @Test
  func `method mutates the paired native instance across calls`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(0)
      object.increment(1)
      object.increment(2)
      object.increment(3)
      """)
    #expect(try value.asInt() == 6)
  }

  @Test
  func `honors the @SharedObject name override on a bound method`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    #expect(try runtime.eval("new expo.modules.MacroSharedObjectModule.RenamedCounter('x').ping()").asString() == "pong")
  }

  // MARK: - @JS properties

  @Test
  func `binds a @JS property on the prototype`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(42)
      object.current
      """)
    #expect(try value.asInt() == 42)
  }

  @Test
  func `binds a settable @JS property, decoding the assigned value`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(0)
      object.label = 'hello'
      object.label
      """)
    #expect(try value.asString() == "hello")
  }

  @Test
  func `stores the first value of a @JS(.cached) property on each instance`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      (() => {
        const first = new expo.modules.MacroSharedObjectModule.MacroCounter(1)
        const second = new expo.modules.MacroSharedObjectModule.MacroCounter(2)
        const ownBeforeRead = Object.prototype.hasOwnProperty.call(first, 'initial')
        const firstInitial = first.initial
        first.increment(10)
        const descriptor = Object.getOwnPropertyDescriptor(first, 'initial')
        return [ownBeforeRead, firstInitial, second.initial, first.initial, descriptor.value, descriptor.writable]
      })()
      """)
    let result = try value.asArray()
    #expect(try result[0].asBool() == false)
    #expect(try result[1].asInt() == 1)
    #expect(try result[2].asInt() == 2)
    #expect(try result[3].asInt() == 1)
    #expect(try result[4].asInt() == 1)
    #expect(try result[5].asBool() == false)
  }

  // MARK: - Static @JS members

  @Test
  func `binds a static @JS method on the constructor`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      object = expo.modules.MacroSharedObjectModule.MacroCounter.make(3)
      object instanceof expo.modules.MacroSharedObjectModule.MacroCounter ? object.increment(4) : -1
      """)
    #expect(try value.asInt() == 7)
    #expect(try runtime.eval("'make' in expo.modules.MacroSharedObjectModule.MacroCounter.prototype").asBool() == false)
  }

  @Test
  func `binds a static async @JS method that returns a promise`() async throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let result = try await runtime.evalAsync("expo.modules.MacroSharedObjectModule.MacroCounter.makeLater(5)")
    #expect(try await result.asInt() == 5)
  }

  @Test
  func `binds a static @JS property on the constructor`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    #expect(try runtime.eval("expo.modules.MacroSharedObjectModule.MacroCounter.maximum").asInt() == 100)
  }

  @Test
  func `a static and an instance @JS member can share a name`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    #expect(try runtime.eval("expo.modules.MacroSharedObjectModule.MacroCounter.current").asString() == "static")
    #expect(try runtime.eval("new expo.modules.MacroSharedObjectModule.MacroCounter(9).current").asInt() == 9)
  }

  // MARK: - Non-primitive decode/encode

  @Test
  func `decodes and encodes a Record across a @JS method`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let result = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(10)
      object.shift({ x: 3, y: 4 })
      """).asObject()
    #expect(try result.getProperty("x").asInt() == 3)
    // value (10) + x (3) + y (4) = 17
    #expect(try result.getProperty("y").asInt() == 17)
  }

  @Test
  func `round-trips an optional return: value and null`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let clamped = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(100)
      object.clamp(40)
      """)
    #expect(try clamped.asInt() == 40)

    // A negative limit returns nil, which encodes as `null`.
    let passthrough = try runtime.eval("object.clamp(-1)")
    #expect(passthrough.isNull() == true)

    // Omitting the trailing argument hits the arity-0 branch and returns nil.
    let omitted = try runtime.eval("new expo.modules.MacroSharedObjectModule.MacroCounter(7).clamp()")
    #expect(omitted.isNull() == true)
  }

  @Test
  func `decodes and encodes another SharedObject across a @JS method`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let value = try runtime.eval(
      """
      a = new expo.modules.MacroSharedObjectModule.MacroCounter(10)
      b = new expo.modules.MacroSharedObjectModule.MacroCounter(5)
      a.added(b).current
      """)
    #expect(try value.asInt() == 15)
  }

  // MARK: - Error propagation

  @Test
  func `a throwing @JS method surfaces a coded JS error`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let code = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(0)
      try { object.validate() } catch (error) { error.code }
      """)
    #expect(try code.asString() == "E_TEST_CODE")
  }

  // MARK: - Release

  // React Native deep-freezes view props in development, so a shared object passed as a prop is
  // frozen by the time its owner releases it.
  @Test
  func `release() releases the native object of a frozen JS object`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let registrySizeBefore = appContext.sharedObjectRegistry.size
    let jsObject = try runtime.eval("object = new expo.modules.MacroSharedObjectModule.MacroCounter(1)").asObject()
    let nativeObject = try SharedObject.native(from: jsObject)
    try runtime.eval("Object.freeze(object); object.release()")
    #expect(nativeObject.sharedObjectId == 0)
    #expect(appContext.sharedObjectRegistry.size == registrySizeBefore)
  }

  @Test
  func `release() can be called again on a frozen JS object`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(1)
      Object.freeze(object)
      object.release()
      object.release()
      """)
  }

  @Test
  func `a released frozen JS object no longer resolves to the native object`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let code = try runtime.eval(
      """
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(1)
      Object.freeze(object)
      object.release()
      try { object.increment(1); 'no error' } catch (error) { error.code }
      """)
    #expect(try code.asString() == "ERR_NATIVE_SHARED_OBJECT_NOT_FOUND")
  }

  @Test
  func `a released frozen JS object no longer receives events`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let jsObject = try runtime.eval(
      """
      calls = 0
      object = new expo.modules.MacroSharedObjectModule.MacroCounter(1)
      object.addListener('ping', () => { calls += 1 })
      Object.freeze(object)
      """).asObject()
    let nativeObject = try SharedObject.native(from: jsObject)
    try runtime.eval("object.release()")
    nativeObject.emit(event: "ping")
    #expect(try runtime.eval("calls").asInt() == 0)
  }

  // MARK: - Alternate-runtime prototype

  @Test
  func `buildSharedObjectPrototype decorates the @JS members for alternate runtimes`() throws {
    register(MacroSharedObjectModule(appContext: appContext))

    // `buildSharedObjectPrototype` is how a SharedObject's proxy is rebuilt in an alternate runtime
    // (e.g. a worklet), so the prototype must be decorated via `_decorateClass` here too.
    let basePrototype = try runtime.eval("expo.SharedObject.prototype").asObject()
    let prototype = try JavaScriptBindings.buildSharedObjectPrototype(MacroCounter.self, in: runtime, basePrototype: basePrototype)
    // Read into plain values first; `#expect` can't capture the non-copyable `JavaScriptObject`.
    let hasMethod = prototype.hasProperty("increment")
    let hasProperty = prototype.hasProperty("current")
    #expect(hasMethod)
    #expect(hasProperty)
  }

  // MARK: - Attached runtimes

  /// Creates a counter in the main runtime as the `counter` global and returns its ID.
  private func createCounter() throws -> Int {
    register(MacroSharedObjectModule(appContext: appContext))
    return try runtime.eval(
      """
      counter = new expo.modules.MacroSharedObjectModule.MacroCounter(1)
      counter.__expo_shared_object_id__
      """).asInt()
  }

  @Test
  func `binds the members of a class without the availableInWorklets option only in the main runtime`() throws {
    register(MacroSharedObjectModule(appContext: appContext))
    let id = try runtime.eval(
      """
      named = new expo.modules.MacroSharedObjectModule.RenamedCounter('a')
      named.__expo_shared_object_id__
      """).asInt()
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("named = expo.SharedObject.__resolveInWorklet(\(id))")

    #expect(try runtime.eval("named.ping()").asString() == "pong")
    #expect(try attachedRuntime.eval("typeof named.ping").asString() == "undefined")
    #expect(try attachedRuntime.eval("Object.getPrototypeOf(named) === expo.SharedObject.prototype").asBool())
  }

  @Test
  func `binds the members of a subclass without the availableInWorklets option only in the main runtime`() throws {
    let leaf = MacroWorkletLeaf()
    try runtime.global().setProperty("leaf", value: try MacroWorkletLeaf.encode(leaf, in: runtime))
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("leaf = expo.SharedObject.__resolveInWorklet(\(leaf.sharedObjectId))")

    #expect(try runtime.eval("leaf.rootMethod() + leaf.leafMethod()").asInt() == 3)
    #expect(try attachedRuntime.eval("leaf.rootMethod()").asInt() == 1)
    #expect(try attachedRuntime.eval("typeof leaf.leafMethod").asString() == "undefined")
  }

  @Test
  func `resolves a shared object to the same JS object in an attached runtime`() throws {
    let id = try createCounter()
    let attachedRuntime = try appContext.addRuntime()
    let isSame = try attachedRuntime.eval(
      "expo.SharedObject.__resolveInWorklet(\(id)) === expo.SharedObject.__resolveInWorklet(\(id))"
    ).getBool()
    #expect(isSame)
  }

  @Test
  func `a shared object resolved in an attached runtime holds the native object`() throws {
    let id = try createCounter()
    let nativeObject = try SharedObject.native(from: try runtime.eval("counter").asObject())
    let attachedRuntime = try appContext.addRuntime()
    let resolvedObject = try attachedRuntime.eval("expo.SharedObject.__resolveInWorklet(\(id))").asObject()
    #expect(try SharedObject.native(from: resolvedObject) === nativeObject)
  }

  @Test
  func `release() in an attached runtime releases the native object`() throws {
    let id = try createCounter()
    let nativeObject = try SharedObject.native(from: try runtime.eval("counter").asObject())
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("expo.SharedObject.__resolveInWorklet(\(id)).release()")
    #expect(nativeObject.sharedObjectId == 0)
  }

  @Test
  func `keeps the native object while an attached runtime has its JS object`() throws {
    let id = try createCounter()
    let nativeObject = try SharedObject.native(from: try runtime.eval("counter").asObject())
    let nativeState = try #require(nativeObject.nativeState)
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("attachedCounter = expo.SharedObject.__resolveInWorklet(\(id))")

    // Collect the JS object in the main runtime.
    let mainRuntime = try runtime
    try mainRuntime.eval("counter = undefined")
    try mainRuntime.execute {
      mainRuntime.collectGarbage { nativeState.javaScriptObject(in: mainRuntime) == nil }
    }
    #expect(nativeObject.sharedObjectId == id)
    #expect(try attachedRuntime.eval("attachedCounter.increment(1)").asInt() == 2)
  }

  @Test
  func `releases the native object when the JS objects of all runtimes are collected`() throws {
    let id = try createCounter()
    let nativeObject = try SharedObject.native(from: try runtime.eval("counter").asObject())
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("attachedCounter = expo.SharedObject.__resolveInWorklet(\(id))")

    let mainRuntime = try runtime
    try mainRuntime.eval("counter = undefined")
    try mainRuntime.execute {
      mainRuntime.collectGarbage()
    }
    try attachedRuntime.eval("attachedCounter = undefined")
    try attachedRuntime.execute {
      attachedRuntime.collectGarbage { nativeObject.sharedObjectId == 0 }
    }
    #expect(nativeObject.sharedObjectId == 0)
  }

  /// Resolves the counter in an attached runtime as the `attachedCounter` global, and adds a listener of the `change`
  /// event there that appends the payloads to the `received` global.
  private func addListenerInAttachedRuntime(counterId id: Int) throws -> JavaScriptRuntime {
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval(
      """
      attachedCounter = expo.SharedObject.__resolveInWorklet(\(id))
      received = []
      subscription = attachedCounter.addListener('change', (value) => { received.push(value) })
      """)
    return attachedRuntime
  }

  /// Waits until the runtime has run the work that was scheduled on it before.
  private func waitForScheduledWork(in runtime: JavaScriptRuntime) throws {
    try runtime.execute {}
  }

  @Test
  func `a listener in an attached runtime gets a native event`() throws {
    let id = try createCounter()
    let nativeObject = try SharedObject.native(from: try runtime.eval("counter").asObject())
    let attachedRuntime = try addListenerInAttachedRuntime(counterId: id)

    nativeObject.emit(event: "change", payload: 5)
    try waitForScheduledWork(in: attachedRuntime)
    #expect(try attachedRuntime.eval("received.join()").asString() == "5")
  }

  @Test
  func `listeners in the main runtime and an attached runtime get a native event once each`() throws {
    let id = try createCounter()
    let mainRuntime = try runtime
    let nativeObject = try SharedObject.native(from: try mainRuntime.eval("counter").asObject())
    try mainRuntime.eval("mainReceived = []; counter.addListener('change', (value) => { mainReceived.push(value) })")
    let attachedRuntime = try addListenerInAttachedRuntime(counterId: id)

    nativeObject.emit(event: "change", payload: 5)
    nativeObject.emit(event: "change", payload: 6)
    try waitForScheduledWork(in: mainRuntime)
    try waitForScheduledWork(in: attachedRuntime)
    #expect(try mainRuntime.eval("mainReceived.join()").asString() == "5,6")
    #expect(try attachedRuntime.eval("received.join()").asString() == "5,6")
  }

  @Test
  func `a listener removed in an attached runtime doesn't get native events`() throws {
    let id = try createCounter()
    let nativeObject = try SharedObject.native(from: try runtime.eval("counter").asObject())
    let attachedRuntime = try addListenerInAttachedRuntime(counterId: id)
    try attachedRuntime.eval("subscription.remove()")

    nativeObject.emit(event: "change", payload: 5)
    try waitForScheduledWork(in: attachedRuntime)
    #expect(try attachedRuntime.eval("received.length").asInt() == 0)
    #expect(try attachedRuntime.eval("attachedCounter.listenerCount('change')").asInt() == 0)
  }

  @Test
  func `emit in an attached runtime calls only the listeners of that runtime`() throws {
    let id = try createCounter()
    let mainRuntime = try runtime
    try mainRuntime.eval("mainReceived = []; counter.addListener('change', (value) => { mainReceived.push(value) })")
    let attachedRuntime = try addListenerInAttachedRuntime(counterId: id)

    try attachedRuntime.eval("attachedCounter.emit('change', 5)")
    #expect(try attachedRuntime.eval("received.join()").asString() == "5")
    #expect(try attachedRuntime.eval("attachedCounter.listenerCount('change')").asInt() == 1)
    #expect(try mainRuntime.eval("mainReceived.length").asInt() == 0)
  }

  @Test
  func `a native event with an AnyArgument payload reaches only the main runtime`() throws {
    let id = try createCounter()
    let mainRuntime = try runtime
    let nativeObject = try SharedObject.native(from: try mainRuntime.eval("counter").asObject())
    try mainRuntime.eval("mainReceived = []; counter.addListener('change', (value) => { mainReceived.push(value) })")
    let attachedRuntime = try addListenerInAttachedRuntime(counterId: id)

    let payload: [String: Any] = ["value": 5]
    nativeObject.emit(event: "change", payload: payload)
    try waitForScheduledWork(in: mainRuntime)
    try waitForScheduledWork(in: attachedRuntime)
    #expect(try mainRuntime.eval("mainReceived[0].value").asInt() == 5)
    #expect(try attachedRuntime.eval("received.length").asInt() == 0)
  }

  @Test
  func `release in the main runtime removes the listeners in an attached runtime`() throws {
    let id = try createCounter()
    let attachedRuntime = try addListenerInAttachedRuntime(counterId: id)

    try runtime.eval("counter.release()")
    try waitForScheduledWork(in: attachedRuntime)
    #expect(try attachedRuntime.eval("attachedCounter.listenerCount('change')").asInt() == 0)
  }

  @Test
  func `resolves a shared object to its JS object in the main runtime`() throws {
    let id = try createCounter()
    _ = try appContext.addRuntime()
    let isSame = try runtime.eval("expo.SharedObject.__resolveInWorklet(\(id)) === counter").getBool()
    #expect(isSame)
  }

  @Test
  func `resolves a shared object in the main runtime after its JS object there was collected`() throws {
    let id = try createCounter()
    let nativeObject = try SharedObject.native(from: try runtime.eval("counter").asObject())
    let nativeState = try #require(nativeObject.nativeState)
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("attachedCounter = expo.SharedObject.__resolveInWorklet(\(id))")

    let mainRuntime = try runtime
    try mainRuntime.eval("counter = undefined")
    try mainRuntime.execute {
      mainRuntime.collectGarbage { nativeState.javaScriptObject(in: mainRuntime) == nil }
    }
    let resolvedObject = try mainRuntime.eval("resolved = expo.SharedObject.__resolveInWorklet(\(id))").asObject()
    #expect(try SharedObject.native(from: resolvedObject) === nativeObject)
    #expect(resolvedObject.getNativeState(as: SharedObjectNativeState.self) === nativeState)
    #expect(try mainRuntime.eval("resolved.__expo_shared_object_id__").asInt() == id)
    #expect(try mainRuntime.eval("resolved.increment(1)").asInt() == 2)
    #expect(appContext.sharedObjectRegistry.size == 1)
  }

  @Test
  func `clearing the registry removes the listeners in the main runtime`() throws {
    _ = try createCounter()
    try runtime.eval("counter.addListener('change', () => {})")
    #expect(try runtime.eval("counter.listenerCount('change')").asInt() == 1)
    appContext.sharedObjectRegistry.clear()
    #expect(try runtime.eval("counter.listenerCount('change')").asInt() == 0)
  }

  /// Adds a listener to the counter in the main runtime, also as the `listener` global, and returns a weak reference
  /// to it.
  private func addListener() throws -> JavaScriptWeakObject.Ref {
    return try runtime.eval(
      """
      listener = () => {}
      counter.addListener('change', listener)
      listener
      """
    ).asObject().createWeak().ref()
  }

  /// Collects garbage in the main runtime and returns whether the object of the weak reference was collected.
  private func isCollected(_ weakObject: JavaScriptWeakObject.Ref) throws -> Bool {
    let mainRuntime = try runtime
    return try mainRuntime.execute {
      mainRuntime.collectGarbage { weakObject.withValue { $0?.lock() } == nil }
      return weakObject.withValue { $0?.lock() } == nil
    }
  }

  @Test
  func `release() in the main runtime removes the listeners of a shared object that an attached runtime has`() throws {
    let id = try createCounter()
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("attachedCounter = expo.SharedObject.__resolveInWorklet(\(id))")
    let listener = try addListener()
    try runtime.eval("counter.release(); listener = undefined")
    #expect(try isCollected(listener))
  }

  @Test
  func `release() in the main runtime removes the listeners of a frozen JS object`() throws {
    _ = try createCounter()
    let listener = try addListener()
    try runtime.eval("Object.freeze(counter); counter.release(); listener = undefined")
    #expect(try isCollected(listener))
  }

  @Test
  func `clearing the registry removes a listener added after release() in the main runtime`() throws {
    let id = try createCounter()
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("attachedCounter = expo.SharedObject.__resolveInWorklet(\(id))")
    // A frozen JS object keeps its native state after `release()`, so `addListener` still finds it.
    try runtime.eval("Object.freeze(counter); counter.release()")
    let listener = try addListener()
    try runtime.eval("listener = undefined")
    appContext.sharedObjectRegistry.clear()
    #expect(try isCollected(listener))
  }

  @Test
  func `release() in an attached runtime removes the listeners in the main runtime`() throws {
    let id = try createCounter()
    let attachedRuntime = try appContext.addRuntime()
    let listener = try addListener()
    try attachedRuntime.eval("expo.SharedObject.__resolveInWorklet(\(id)).release()")
    try runtime.eval("listener = undefined")
    #expect(try isCollected(listener))
  }

  @Test
  func `returns a shared object to the main runtime with the native state of an attached runtime`() throws {
    let id = try createCounter()
    let nativeObject = try SharedObject.native(from: try runtime.eval("counter").asObject(), as: MacroCounter.self)
    let nativeState = try #require(nativeObject.nativeState)
    let attachedRuntime = try appContext.addRuntime()
    try attachedRuntime.eval("attachedCounter = expo.SharedObject.__resolveInWorklet(\(id))")

    let mainRuntime = try runtime
    try mainRuntime.eval("counter = undefined")
    try mainRuntime.execute {
      mainRuntime.collectGarbage { nativeState.javaScriptObject(in: mainRuntime) == nil }
    }
    let returnedObject = try MacroCounter.encode(nativeObject, in: mainRuntime).asObject()
    #expect(returnedObject.getNativeState(as: SharedObjectNativeState.self) === nativeState)
    #expect(nativeObject.sharedObjectId == id)

    // A release in the main runtime releases the object in the attached runtime too.
    mainRuntime.global().setProperty("returnedCounter", value: returnedObject.asValue())
    try mainRuntime.eval("returnedCounter.release()")
    #expect(throws: (any Error).self) {
      try attachedRuntime.eval("attachedCounter.increment(1)")
    }
  }

  @Test
  func `returns a new shared object to an attached runtime`() throws {
    let id = try createCounter()
    let attachedRuntime = try appContext.addRuntime()
    let result = try attachedRuntime.eval(
      """
      attachedCounter = expo.SharedObject.__resolveInWorklet(\(id))
      added = attachedCounter.added(attachedCounter)
      added.increment(1)
      """)
    #expect(try result.asInt() == 3)
    let addedObject = try attachedRuntime.eval("added").asObject()
    #expect(try SharedObject.native(from: addedObject) is MacroCounter)
  }
}
