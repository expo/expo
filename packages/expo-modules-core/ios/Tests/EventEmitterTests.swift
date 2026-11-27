// Copyright 2022-present 650 Industries. All rights reserved.

import Testing

@testable import ExpoModulesCore

@Suite("EventEmitter JS class")
@JavaScriptActor
struct EventEmitterTests {
  let appContext = AppContext.create()
  var runtime: ExpoRuntime {
    get throws {
      try appContext.runtime
    }
  }

  @Test
  func `exists`() throws {
    let eventEmitterClass = try runtime.eval("expo.EventEmitter")
    #expect(eventEmitterClass.kind == .function)
  }

  @Test
  func `has functions in prototype`() throws {
    let prototype = try runtime.eval("expo.EventEmitter.prototype").asObject()
    let addListener = prototype.getProperty("addListener")
    let removeListener = prototype.getProperty("removeListener")
    let removeAllListeners = prototype.getProperty("removeAllListeners")
    let emit = prototype.getProperty("emit")

    #expect(addListener.kind == .function)
    #expect(removeListener.kind == .function)
    #expect(removeAllListeners.kind == .function)
    #expect(emit.kind == .function)
  }

  @Test
  func `creates an instance`() throws {
    let eventEmitter = try runtime.eval("new expo.EventEmitter()")
    #expect(eventEmitter.kind == .object)
  }

  @Test
  func `calls a listener`() throws {
    let result = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "result = null",
      "emitter.addListener('test', payload => { result = payload })",
      "emitter.emit('test', 'it\\'s a payload')",
      "result"
    ])
    #expect(result.kind == .string)
    #expect(try result.asString() == "it's a payload")
  }

  @Test
  func `removes a listener`() throws {
    let result = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "result = null",
      "listener = () => { result = 1 }",
      "emitter.addListener('test', listener)",
      "emitter.removeListener('test', listener)",
      "emitter.emit('test')",
      "result"
    ])
    #expect(result.kind == .null)
  }

  @Test
  func `removes all listeners`() throws {
    let result = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "result = null",
      "emitter.addListener('test', () => { result = 1 })",
      "emitter.addListener('test', () => { result = 2 })",
      "emitter.removeAllListeners('test')",
      "emitter.emit('test')",
      "result"
    ])
    #expect(result.kind == .null)
  }

  @Test
  func `emits with multiple arguments`() throws {
    let args = try runtime
      .eval([
        "emitter = new expo.EventEmitter()",
        "result = null",
        "emitter.addListener('test', (a, b, c) => { result = [a, b, c] })",
        "emitter.emit('test', 14, 2, 24)",
        "result"
      ])
      .asArray()
      .map({ try $0.asInt() })

    #expect(args.count == 3)
    #expect(args[0] == 14)
    #expect(args[1] == 2)
    #expect(args[2] == 24)
  }

  @Test
  func `returns listener count with listeners added`() throws {
    let listenerCount = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "emitter.addListener('test', () => {})",
      "emitter.addListener('test', () => {})",
      "emitter.listenerCount('test')"
    ])
    #expect(listenerCount.kind == .number)
    #expect(try listenerCount.asInt() == 2)
  }

  @Test
  func `returns listener count without any listeners`() throws {
    let listenerCount = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "emitter.listenerCount('test')"
    ])
    #expect(listenerCount.kind == .number)
    #expect(try listenerCount.asInt() == 0)
  }

  @Test
  func `returns listener count for the proper event`() throws {
    let listenerCount = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "emitter.addListener('test1', () => {})",
      "emitter.addListener('test1', () => {})",
      "emitter.addListener('test2', () => {})",
      "emitter.listenerCount('test2')"
    ])
    #expect(listenerCount.kind == .number)
    #expect(try listenerCount.asInt() == 1)
  }

  @Test
  func `calls startObserving on addListener`() throws {
    var calls: Int = 0
    var receivedEventName: String?
    let eventName = "testEvent"
    let eventNameValue = JavaScriptValue(try runtime, eventName)
    let listenerA = try runtime.createFunction("listenerA") { _, _, _, _ in }
    let listenerB = try runtime.createFunction("listenerB") { _, _, _, _ in }
    let observer = try setupEventObserver(runtime: runtime, functionName: "startObserving") { arguments in
      receivedEventName = try arguments[0].asString()
      calls = calls + 1
    }

    try observer.addListener.call(this: observer.emitter, arguments: listenerArguments(eventName, listenerA, in: runtime))
    try observer.addListener.call(this: observer.emitter, arguments: listenerArguments(eventName, listenerB, in: runtime))

    #expect(calls == 1)
    #expect(receivedEventName == eventName)
  }

  @Test
  func `calls stopObserving on removeListener`() throws {
    var calls: Int = 0
    var receivedEventName: String?
    let eventName = "testEvent"
    let listener = try runtime.createFunction("listener") { _, _, _, _ in }
    let observer = try setupEventObserver(runtime: runtime, functionName: "stopObserving") { arguments in
      receivedEventName = try arguments[0].asString()
      calls = calls + 1
    }

    try observer.addListener.call(this: observer.emitter, arguments: listenerArguments(eventName, listener, in: runtime))
    try observer.removeListener.call(this: observer.emitter, arguments: listenerArguments(eventName, listener, in: runtime))
    try observer.removeListener.call(this: observer.emitter, arguments: listenerArguments(eventName, listener, in: runtime))

    #expect(calls == 1)
    #expect(receivedEventName == eventName)
  }

  @Test
  func `calls stopObserving on removeAllListeners`() throws {
    var calls: Int = 0
    var receivedEventName: String?
    let eventName = "testEvent"
    let listener = try runtime.createFunction("listener") { _, _, _, _ in }
    let observer = try setupEventObserver(runtime: runtime, functionName: "stopObserving") { arguments in
      receivedEventName = try arguments[0].asString()
      calls = calls + 1
    }

    try observer.addListener.call(this: observer.emitter, arguments: listenerArguments(eventName, listener, in: runtime))
    try observer.removeAllListeners.call(this: observer.emitter, arguments: eventName)
    try observer.removeAllListeners.call(this: observer.emitter, arguments: eventName)

    #expect(calls == 1)
    #expect(receivedEventName == eventName)
  }

  @Test
  func `returns a subscription`() throws {
    let subscription = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "subscription = emitter.addListener('test', () => {})"
    ])

    #expect(try subscription.asObject().getPropertyNames().contains("remove"))
    #expect(try subscription.asObject().getProperty("remove").kind == .function)
  }

  @Test
  func `removes a listener from subscription`() throws {
    let wasCalled = try runtime.eval([
      "wasCalled = false",
      "emitter = new expo.EventEmitter()",
      "subscription = emitter.addListener('test', () => { wasCalled = true })",
      "subscription.remove()",
      "emitter.emit('test')",
      "wasCalled"
    ])

    #expect(try wasCalled.asBool() == false)
  }

  @Test
  func `does not remove a listener added again after its subscription was removed`() throws {
    let callCount = try runtime.eval([
      "callCount = 0",
      "emitter = new expo.EventEmitter()",
      "listener = () => { callCount++ }",
      "subscription = emitter.addListener('test', listener)",
      "subscription.remove()",
      "emitter.addListener('test', listener)",
      "subscription.remove()",
      "emitter.emit('test')",
      "callCount"
    ])

    #expect(try callCount.asInt() == 1)
  }

  @Test
  func `removes only related listener`() throws {
    let counter = try runtime.eval([
      "counter = 0",
      "emitter = new expo.EventEmitter()",
      "subscription1 = emitter.addListener('test', () => { counter |= 1 })",
      "subscription2 = emitter.addListener('test', () => { counter |= 2 })",
      "subscription1.remove()",
      "emitter.emit('test')",
      "counter"
    ])

    #expect(try counter.asInt() == 2)
  }

  @Test
  func `provides backwards compatibility for the legacy wrapper`() throws {
    let emittersAreEqual = try runtime.eval([
      "emitterA = new expo.EventEmitter()",
      "emitterB = new expo.EventEmitter(emitterA)",
      "emitterA === emitterB"
    ])
    #expect(try emittersAreEqual.asBool() == true)
  }

  @Test
  func `calls all listeners even if removed by a listener`() throws {
    // The third listener should be called even though it was already removed by the second listener.
    let result = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "result = 0",
      "listener = () => emitter.removeAllListeners('test')",
      "emitter.addListener('test', () => result |= 1)",
      "emitter.addListener('test', listener)",
      "emitter.addListener('test', () => result |= 2)",
      "emitter.emit('test')",
      "result"
    ])
    #expect(try result.asInt() == 3)
  }

  @Test
  func `calls only existing listeners even if a listener adds more`() throws {
    // The listener added in the second listener shouldn't be called.
    let result = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "result = 0",
      "emitter.addListener('test', () => result |= 1)",
      "emitter.addListener('test', () => emitter.addListener('test', () => result |= 2))",
      "emitter.addListener('test', () => result |= 4)",
      "emitter.emit('test')",
      "result"
    ])
    #expect(try result.asInt() == 5)
  }

  @Test
  func `throws when adding a listener to a frozen emitter`() throws {
    _ = try runtime.eval("emitter = Object.freeze(new expo.EventEmitter())")
    let message = try errorMessage(of: "emitter.addListener('test', () => {})")
    #expect(message?.contains("can't keep event listeners") == true)
  }

  @Test
  func `throws when adding a listener through a Proxy`() throws {
    _ = try runtime.eval("emitter = new Proxy(new expo.EventEmitter(), {})")
    let message = try errorMessage(of: "emitter.addListener('test', () => {})")
    #expect(message?.contains("can't keep event listeners") == true)
  }

  @Test
  func `rethrows the error of an observing function getter`() throws {
    _ = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "Object.defineProperty(emitter, 'startObserving', { get() { throw new Error('getter error') } })",
    ])
    #expect(try errorMessage(of: "emitter.addListener('test', () => {})") == "getter error")
  }

  @Test
  func `rethrows the error of a constructor getter`() throws {
    _ = try runtime.eval([
      "Emitter = class extends expo.EventEmitter {}",
      "Object.defineProperty(Emitter.prototype, 'constructor', { get() { throw new Error('getter error') } })",
    ])
    #expect(try errorMessage(of: "new Emitter({})") == "getter error")
  }

  @Test
  func `rethrows the error that instanceof throws in the constructor`() throws {
    _ = try runtime.eval("value = new Proxy({}, { getPrototypeOf() { throw new Error('trap error') } })")
    #expect(try errorMessage(of: "new expo.EventEmitter(value)") == "trap error")
  }

  @Test
  func `rethrows the error of a remove getter in removeSubscription`() throws {
    _ = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "subscription = { get remove() { throw new Error('getter error') } }",
    ])
    #expect(try errorMessage(of: "emitter.removeSubscription(subscription)") == "getter error")
  }

  @Test
  func `calls a listener with the emitter as this`() throws {
    let result = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "result = null",
      "emitter.addListener('test', function () { result = this === emitter })",
      "emitter.emit('test')",
      "result"
    ])
    #expect(try result.asBool() == true)
  }

  @Test(arguments: [
    "emitter.addListener(1, () => {})",
    "emitter.addListener('test', 1)",
    "emitter.removeListener('test')",
    "emitter.emit()",
    "emitter.listenerCount()",
    "expo.EventEmitter.prototype.emit.call(5, 'test')",
  ])
  func `throws for invalid arguments`(code: String) throws {
    _ = try runtime.eval("emitter = new expo.EventEmitter()")
    #expect(try errorMessage(of: code) != nil)
  }

  @Test(arguments: ["{}", "5"])
  func `creates an emitter when the argument isn't an event emitter`(argument: String) throws {
    let result = try runtime.eval([
      "value = \(argument)",
      "emitter = new expo.EventEmitter(value)",
      "emitter !== value && emitter instanceof expo.EventEmitter"
    ])
    #expect(try result.asBool() == true)
  }

  @Test
  func `supports subclasses`() throws {
    let result = try runtime.eval([
      "Emitter = class extends expo.EventEmitter {}",
      "emitter = new Emitter()",
      "result = 0",
      "emitter.addListener('test', () => result += 1)",
      "emitter.emit('test')",
      "result"
    ])
    #expect(try result.asInt() == 1)
    #expect(try runtime.eval("new Emitter(emitter) === emitter").asBool() == true)
    #expect(try runtime.eval("emitter instanceof expo.EventEmitter").asBool() == true)
  }

  @Test
  func `finds the listeners of an event name built at runtime`() throws {
    let result = try runtime.eval([
      "emitter = new expo.EventEmitter()",
      "result = 0",
      "emitter.addListener(['te', 'st'].join(''), () => result += 1)",
      "emitter.emit('test')",
      "emitter.emit(['t', 'est'].join(''))",
      "result"
    ])
    #expect(try result.asInt() == 2)
    #expect(try runtime.eval("emitter.listenerCount('test')").asInt() == 1)
  }

  @Test(arguments: ["new expo.EventEmitter()", "expo.modules.TestModule"])
  func `adds and calls listeners in an attached runtime`(emitter: String) throws {
    appContext.moduleRegistry.register(holder: mockModuleHolder(appContext) {
      Name("TestModule")
    })
    let attachedRuntime = JavaScriptRuntime()
    try appContext.attach(runtime: attachedRuntime)
    let result = try attachedRuntime.eval(
      """
      (() => {
        const emitter = \(emitter);
        let calls = 0;
        emitter.addListener('test', () => { calls += 1 });
        emitter.emit('test');
        return calls * 10 + emitter.listenerCount('test');
      })()
      """
    )
    #expect(try result.asInt() == 11)
  }

  /// Runs the JS code in a `try` statement, and returns the message of the error that it throws, or `nil`.
  private func errorMessage(of code: String) throws -> String? {
    let message = try runtime.eval("(() => { try { \(code); return null } catch (error) { return error.message } })()")
    return message.isNull() ? nil : try message.asString()
  }
}

// MARK: - Helpers

private struct EventObserver: ~Copyable {
  let emitter: JavaScriptObject
  let addListener: JavaScriptFunction
  let removeListener: JavaScriptFunction
  let removeAllListeners: JavaScriptFunction

  init(emitter: consuming JavaScriptObject) throws {
    // Resolve everything that can throw into locals first, then assign the stored properties in one
    // uninterrupted block — a `~Copyable` type can't be left partially initialized on a throwing path.
    let addListener = try emitter.getPropertyAsFunction("addListener")
    let removeListener = try emitter.getPropertyAsFunction("removeListener")
    let removeAllListeners = try emitter.getPropertyAsFunction("removeAllListeners")
    self.addListener = addListener
    self.removeListener = removeListener
    self.removeAllListeners = removeAllListeners
    self.emitter = emitter
  }
}

/// The arguments of `addListener` and `removeListener`: the event name and the listener.
@JavaScriptActor
private func listenerArguments(
  _ eventName: String,
  _ listener: borrowing JavaScriptFunction,
  in runtime: JavaScriptRuntime
) throws -> JavaScriptValuesBuffer {
  let arguments = JavaScriptValuesBuffer.allocate(in: runtime, capacity: 2)
  try arguments.emplace(eventName, at: 0, in: runtime)
  arguments.emplace(listener.asValue(), at: 1)
  return arguments
}

@JavaScriptActor
private func setupEventObserver(
  runtime: ExpoRuntime,
  functionName: String,
  callback: @escaping (_ arguments: consuming JavaScriptValuesBuffer) throws -> Void
) throws -> EventObserver {
  let emitter = try runtime.eval("new expo.EventEmitter()").asObject()
  let observingFunction = runtime.createFunction(functionName) { [callback] _, arguments, _, _ in
    try callback(arguments)
  }

  emitter.setProperty(functionName, value: observingFunction)

  return try EventObserver(emitter: emitter)
}
