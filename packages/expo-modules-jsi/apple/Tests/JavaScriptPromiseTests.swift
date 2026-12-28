import ExpoModulesJSI
import Foundation
import Testing

/// Carries a single answer out of a host function back to the test body. Written on the runtime's
/// JavaScript thread and read after the `await()` that triggered the write has resumed, so the two
/// accesses are already ordered.
private final class ThreadFlag: @unchecked Sendable {
  var value: Bool?
}

/// A `JavaScriptEncodable` whose `encode` always throws, for exercising the encodable `resolve`'s
/// encode-failure path.
private struct FailingEncodable: JavaScriptEncodable {
  struct EncodingError: Error {}
  static func encode(_ value: FailingEncodable, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    throw EncodingError()
  }
}

/// Records whether `FlaggingEncodable` was encoded. Written on the JavaScript thread and read after the
/// test drained it.
private final class EncodeFlag: @unchecked Sendable {
  var isEncoded = false
}

/// A `JavaScriptEncodable` that records when it's encoded, which happens only when the work that settles
/// with it runs.
private struct FlaggingEncodable: JavaScriptEncodable {
  let flag: EncodeFlag

  static func encode(_ value: FlaggingEncodable, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
    value.flag.isEncoded = true
    return .undefined()
  }
}

@Suite
@JavaScriptActor
struct JavaScriptPromiseTests {
  @Test
  func `create deferred promise`() async throws {
    let runtime = JavaScriptRuntime()
    let promise = try JavaScriptPromise(runtime)

    #expect(promise.isDeferred == true)
  }

  @Test
  func `deferred promises from separate runtimes settle independently`() async throws {
    let first = await TestRuntimeScheduler().makeRuntime()
    let second = await TestRuntimeScheduler().makeRuntime()
    let firstPromise = try await first.scheduler.runIsolated {
      UncheckedSendable(value: try JavaScriptPromise(first.runtime))
    }
    let secondPromise = try await second.scheduler.runIsolated {
      UncheckedSendable(value: try JavaScriptPromise(second.runtime))
    }
    firstPromise.value.resolve(1.0)
    secondPromise.value.resolve(2.0)
    #expect(try await firstPromise.value.await().getDouble() == 1.0)
    #expect(try await secondPromise.value.await().getDouble() == 2.0)
  }

  @Test
  func `creating many deferred promises reuses one runtime-level helper`() throws {
    let runtime = JavaScriptRuntime()
    for _ in 0..<1_000 {
      let promise = try JavaScriptPromise(runtime)
      promise.resolve(42.0)
    }
    // The only object the wrapper may leave on `globalThis` is the long-lived-objects anchor; a
    // per-promise helper leaking into the global scope would show up as extra own properties.
    let ownGlobals = try runtime.eval("Object.getOwnPropertyNames(globalThis).length").getInt()
    let freshGlobals = try JavaScriptRuntime().eval("Object.getOwnPropertyNames(globalThis).length").getInt()
    #expect(ownGlobals - freshGlobals <= 1)
  }

  @Test
  func `creating and settling a deferred promise installs no then handlers until awaited`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      try runtime.eval(
        """
        globalThis.thenCalls = 0;
        const originalThen = Promise.prototype.then;
        Promise.prototype.then = function (...args) {
          globalThis.thenCalls++;
          return originalThen.apply(this, args);
        };
        """
      )
      let promise = try JavaScriptPromise(runtime)
      promise.resolve(42.0)
      #expect(try runtime.eval("globalThis.thenCalls").getInt() == 0)
      let result = try await promise.await()
      #expect(result.getInt() == 42)
      #expect(try await runtime.execute { try runtime.eval("globalThis.thenCalls").getInt() } == 1)
    }
  }

  @Test
  func `awaiting a deferred promise that settled long before delivers the value`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)
      promise.resolve("late")
      // Let the engine run its reactions before anything is awaited.
      try runtime.drainMicrotasks()
      let result = try await promise.await().ref()
      #expect(try await runtime.execute { try result.take().getString() } == "late")
    }
  }

  @Test
  func `deferred promise construction throws when Promise constructor is unavailable`() throws {
    let runtime = JavaScriptRuntime()
    try runtime.eval("globalThis.Promise = undefined")

    #expect(throws: Error.self) {
      _ = try JavaScriptPromise(runtime)
    }
  }

  @Test
  func `resolve promise with value`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      promise.resolve(JavaScriptValue(runtime, 42))

      let result = try await promise.await()
      #expect(result.getInt() == 42)
    }
  }

  @Test
  func `resolve with a both-conforming value keeps its representable type`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      // A 64-bit integer conforms to both `JavaScriptRepresentable` and `JavaScriptEncodable`. The
      // encodable overload is disfavored, so it resolves through the representable path and stays a JS
      // `number`, rather than encoding to a `bigint` (`Int64.encode`) or rejecting for exceeding the
      // safe-integer range (`Int.encode`).
      let promise = try JavaScriptPromise(runtime)
      promise.resolve(Int64(42))
      let result = try await promise.await()
      #expect(result.isNumber() == true)
      #expect(result.getInt() == 42)
    }
  }

  @Test
  func `resolve promise with an encodable-only value`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      // `Date` is `JavaScriptEncodable` but not `JavaScriptRepresentable`, so it can only settle the
      // promise through the encodable overload. It encodes to a JS `Date`.
      let promise = try JavaScriptPromise(runtime)
      let date = Date(timeIntervalSince1970: 1000)
      promise.resolve(date)
      let result = try await promise.await().ref()
      let milliseconds = try await runtime.execute {
        try result.take().getObject().callFunction("getTime").asDouble()
      }
      #expect(milliseconds == 1_000_000)
    }
  }

  @Test
  func `resolve rejects the promise when encoding throws`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      // The encodable `resolve` encodes on the JavaScript thread; if that throws, the promise must
      // reject with the thrown error rather than fulfill.
      let promise = try JavaScriptPromise(runtime)
      promise.resolve(FailingEncodable())
      await #expect(throws: Error.self) {
        _ = try await promise.await()
      }
    }
  }

  @Test
  func `resolve promise with string`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      promise.resolve(JavaScriptValue(runtime, "hello"))

      let result = try await promise.await().ref()
      #expect(try await runtime.execute { try result.take().getString() } == "hello")
    }
  }

  @Test
  func `resolve promise with object`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      let obj = runtime.createObject()
      obj.setProperty("value", value: 42)
      promise.resolve(obj.asValue())

      let result = try await promise.await().ref()
      let value = try await runtime.execute {
        try result.take().getObject().getProperty("value").getInt()
      }
      #expect(value == 42)
    }
  }

  @Test
  func `awaiting a settled promise again delivers the value again`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      let obj = runtime.createObject()
      obj.setProperty("value", value: 42)
      promise.resolve(obj.asValue())

      let firstRef = try await promise.await().ref()
      let secondRef = try await promise.await().ref()
      try await runtime.execute {
        let first: JavaScriptValue = try firstRef.take()
        let second: JavaScriptValue = try secondRef.take()
        #expect(first.getObject().getProperty("value").getInt() == 42)
        #expect(second.getObject().getProperty("value").getInt() == 42)
        // Both reads clone the same settled object.
        let isSameObject = first.isEqual(to: second)
        #expect(isSameObject)
      }
    }
  }

  @Test
  func `reject promise with error`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      struct TestError: Error {
        var localizedDescription: String { "Test error message" }
      }

      promise.reject(TestError())

      await #expect(throws: Error.self) {
        _ = try await promise.await()
      }
    }
  }

  @Test
  func `wrap existing resolved promise`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let resolvedPromise = try runtime.eval("Promise.resolve(42)").getPromise()
      let result = try await resolvedPromise.await()

      #expect(result.getInt() == 42)
    }
  }

  @Test
  func `wrap existing rejected promise`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let rejectedPromise = try runtime.eval("Promise.reject(new Error('test error'))").getPromise()

      await #expect(throws: Error.self) {
        _ = try await rejectedPromise.await()
      }
    }
  }

  @Test
  func `awaiting a wrapped thenable reads its then getter once`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let thenable = try runtime.eval(
        """
        globalThis.thenReads = 0;
        ({
          get then() {
            thenReads += 1;
            if (thenReads > 1) {
              throw new Error('then was read again');
            }
            return (resolve) => resolve(42);
          }
        })
        """
      )
      let promise = try JavaScriptPromise(runtime, thenable.getObject())
      #expect(try await promise.await().getInt() == 42)
      let reads = try await runtime.execute { try runtime.eval("thenReads").getInt() }
      #expect(reads == 1)
    }
  }

  @Test
  func `creating a promise throws when the Promise constructor doesn't call its executor`() throws {
    let runtime = JavaScriptRuntime()
    _ = try runtime.eval("globalThis.Promise = function (executor) { this.executor = executor; }")
    #expect(throws: (any Error).self) {
      _ = try JavaScriptPromise(runtime)
    }
    #expect(runtime.longLivedObjects.count == 0)
  }

  @Test
  func `wrapped promise setup throws when then is unavailable`() throws {
    let runtime = JavaScriptRuntime()
    let promiseValue = try runtime.eval(
      """
      const promise = Promise.resolve(42);
      promise.then = undefined;
      promise;
      """
    )

    #expect(throws: Error.self) {
      _ = try promiseValue.getPromise()
    }
    // A failed initializer must not leave its state registered, or it would pin the promise object
    // in the collection until teardown even though no `JavaScriptPromise` escaped.
    #expect(runtime.longLivedObjects.count == 0)
  }

  @Test
  func `wrapped promise setup throws cleanly when then getter throws`() throws {
    let runtime = JavaScriptRuntime()
    let thenableValue = try runtime.eval(
      """
      const obj = {};
      Object.defineProperty(obj, 'then', {
        get() { throw new Error('getter boom'); }
      });
      obj;
      """
    )

    #expect(throws: Error.self) {
      _ = try JavaScriptPromise(runtime, thenableValue.getObject())
    }
    #expect(runtime.longLivedObjects.count == 0)
  }

  @Test
  func `reject promise with JavaScriptThrowable preserves message and code`() async throws {
    struct CodedError: JavaScriptThrowable {
      var message: String
      var code: String
    }

    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let codedPromise = try JavaScriptPromise(runtime)
      codedPromise.reject(CodedError(message: "coded failure", code: "ERR_CODED"))

      let codedError = await #expect(throws: JavaScriptError.self) {
        _ = try await codedPromise.await()
      }
      let thrownCoded = try #require(codedError)
      try await runtime.execute {
        let obj = thrownCoded.toValue().getObject()
        #expect(obj.getProperty("message").getString() == "coded failure")
        #expect(obj.getProperty("code").getString() == "ERR_CODED")
        #expect(thrownCoded.toValue().is("Error") == true)
      }

      let messageOnlyPromise = try JavaScriptPromise(runtime)
      messageOnlyPromise.reject(CodedError(message: "plain failure", code: ""))

      let plainError = await #expect(throws: JavaScriptError.self) {
        _ = try await messageOnlyPromise.await()
      }
      let thrownPlain = try #require(plainError)
      try await runtime.execute {
        let obj = thrownPlain.toValue().getObject()
        #expect(obj.getProperty("message").getString() == "plain failure")
        #expect(obj.getProperty("code").isUndefined() == true)
        #expect(thrownPlain.toValue().is("Error") == true)
      }
    }
  }

  @Test
  func `deferred promise handles reentrant custom Promise constructor and delayed executor calls`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      var innerPromiseRef: JavaScriptPromise.Ref?
      let makeInner = runtime.createFunction("makeInner") { _, _, result, runtime in
        let inner = try JavaScriptPromise(runtime)
        result.emplace(inner.asValue())
        innerPromiseRef = inner.ref()
      }
      runtime.global().setProperty("makeInner", value: makeInner)

      try runtime.eval(
        """
        const NativePromise = globalThis.Promise;
        let depth = 0;
        globalThis.savedExecutor = null;
        globalThis.Promise = function CustomPromise(executor) {
          depth++;
          try {
            if (depth === 1) {
              globalThis.savedExecutor = executor;
              globalThis.innerJsPromise = makeInner();
            }
            return new NativePromise(executor);
          } finally {
            depth--;
          }
        };
        """
      )

      let outer = try JavaScriptPromise(runtime)
      // Calling the saved executor after construction returned must be a safe no-op.
      _ = try runtime.eval("globalThis.savedExecutor(() => {}, () => {})")

      outer.resolve(1)
      let innerRef = try #require(innerPromiseRef)
      let inner: JavaScriptPromise = try innerRef.take()
      inner.resolve(2)

      #expect(try await outer.await().getInt() == 1)
      #expect(try await inner.await().getInt() == 2)
    }
  }

  @Test
  func `wrap pending promise that resolves later`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let pendingPromise =
        try runtime
        .eval("new Promise((resolve) => { Promise.resolve().then(() => resolve(100)) })")
        .getPromise()
      let result = try await pendingPromise.await()

      #expect(result.getInt() == 100)
    }
  }

  @Test
  func `asValue returns promise object`() throws {
    let runtime = JavaScriptRuntime()
    let promise = try JavaScriptPromise(runtime)
    let value = promise.asValue()

    #expect(value.isObject() == true)
  }

  @Test
  func `promise can be passed to JavaScript`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      runtime.global().setProperty("testPromise", value: promise.asValue())
      promise.resolve(42)

      let result = try await runtime.eval("globalThis.testPromise").getPromise().await()

      #expect(result.getInt() == 42)
    }
  }

  @Test
  func `promise can be chained in JavaScript`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      runtime.global().setProperty("testPromise", value: promise.asValue())

      // Chain the promise in JavaScript
      let chainedPromise = try runtime.eval("globalThis.testPromise.then(x => x * 2)").getPromise()

      // Resolve the original promise
      promise.resolve(21)

      // Verify the chained promise
      let result = try await chainedPromise.await()
      #expect(result.getInt() == 42)
    }
  }

  @Test
  func `resolve with boolean`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      promise.resolve(JavaScriptValue(runtime, true))

      let result = try await promise.await()
      #expect(result.getBool() == true)
    }
  }

  @Test
  func `resolve with null`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      promise.resolve(JavaScriptValue.null())

      let result = try await promise.await()
      #expect(result.isNull() == true)
    }
  }

  @Test
  func `resolve with undefined`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      promise.resolve(JavaScriptValue.undefined())

      let result = try await promise.await()
      #expect(result.isUndefined() == true)
    }
  }

  @Test
  func `resolve with array`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      promise.resolve([1, 2, 3])

      let value = try await promise.await().ref()

      try await runtime.execute {
        let result = try value.take().getArray()
        #expect(result.length == 3)
        #expect(result[0].getInt() == 1)
        #expect(result[1].getInt() == 2)
        #expect(result[2].getInt() == 3)
      }
    }
  }

  @Test
  func `multiple promises resolve independently`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise1 = try JavaScriptPromise(runtime)
      let promise2 = try JavaScriptPromise(runtime)

      promise1.resolve(10)
      promise2.resolve(20)

      let result1 = try await promise1.await()
      let result2 = try await promise2.await()

      #expect(result1.getInt() == 10)
      #expect(result2.getInt() == 20)
    }
  }

  @Test
  func `promise from async JavaScript function`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let result =
        try await runtime
        .eval("(async function() { return 42; })")
        .getFunction()
        .call()
        .getPromise()
        .await()

      #expect(result.getInt() == 42)
    }
  }

  @Test
  func `promise from async JavaScript function with arguments`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let result =
        try await runtime
        .eval("(async function(a, b) { return a + b; })")
        .getFunction()
        .call(arguments: 15, 27)
        .getPromise()
        .await()

      #expect(result.getInt() == 42)
    }
  }

  @Test
  func `promise catches JavaScript errors`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise =
        try runtime
        .eval("(async function() { throw new Error('async error'); })")
        .getFunction()
        .call()
        .getPromise()

      await #expect(throws: Error.self) {
        _ = try await promise.await()
      }
    }
  }

  @Test
  func `resolve promise from a task`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      // Resolve from a task
      Task.detached {
        try await Task.sleep(nanoseconds: 10_000_000) // 10ms
        promise.resolve(99)
      }

      let result = try await promise.await()
      #expect(result.getInt() == 99)
    }
  }

  @Test
  func `reject promise from a task while awaiting`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)

      struct TestError: Error {}

      // Reject after the await has already suspended on the pending promise. This must throw, not
      // resume the awaiting caller with the rejection value as if it were fulfilled.
      Task.detached {
        try await Task.sleep(nanoseconds: 10_000_000) // 10ms
        promise.reject(TestError())
      }

      await #expect(throws: Error.self) {
        _ = try await promise.await()
      }
    }
  }

  @Test
  func `awaiting off the JavaScript thread installs the then callbacks on it`() async throws {
    let testRuntime = await TestRuntimeScheduler().makeRuntime()
    let installedOnJavaScriptThread = ThreadFlag()

    let promise = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      // A thenable whose `then` records where the engine called it from, then fulfills right away
      // so the `await()` below completes and the recorded answer can be read.
      let thenable = runtime.createObject()
      let then = runtime.createFunction("then") { _, arguments, result, runtime in
        installedOnJavaScriptThread.value = runtime.isOnJavaScriptThread()
        result.emplace(try arguments[0].getFunction().call(arguments: 42))
      }
      thenable.setProperty("then", value: then.asValue())
      return UncheckedSendable(value: try JavaScriptPromise(runtime, thenable))
    }

    // The test body runs on the cooperative pool, never on the runtime's dedicated thread, so this
    // `await()` is the off-thread case. Installing the callbacks calls `then`, which is JavaScript,
    // and JavaScript for this runtime may only run on the thread that owns it.
    #expect(testRuntime.runtime.isOnJavaScriptThread() == false)

    let result = try await promise.value.await()

    #expect(result.getInt() == 42)
    #expect(installedOnJavaScriptThread.value == true)
  }

  @Test
  func `settling promise more than once is ignored`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      struct TestError: Error, Sendable {}

      let promise = try JavaScriptPromise(runtime)

      runtime.global().setProperty("testPromise", value: promise.asValue())
      promise.resolve(42)
      promise.reject(TestError())
      promise.resolve(100)

      let result = try await promise.await()

      #expect(result.getInt() == 42)
    }
  }

  @Test
  func `promise all`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise1 = try JavaScriptPromise(runtime)
      let promise2 = try JavaScriptPromise(runtime)
      let promise3 = try JavaScriptPromise(runtime)

      runtime.global().setProperty("p1", value: promise1.asValue())
      runtime.global().setProperty("p2", value: promise2.asValue())
      runtime.global().setProperty("p3", value: promise3.asValue())

      let promiseAll =
        try runtime
        .eval("Promise.all([globalThis.p1, globalThis.p2, globalThis.p3])")
        .getPromise()

      promise1.resolve(JavaScriptValue(runtime, 1))
      promise2.resolve(JavaScriptValue(runtime, 2))
      promise3.resolve(JavaScriptValue(runtime, 3))

      let value = try await promiseAll.await().ref()

      try await runtime.execute {
        let array = try value.take().getArray()
        #expect(array.length == 3)
        #expect(try array.getValue(at: 0).getInt() == 1)
        #expect(try array.getValue(at: 1).getInt() == 2)
        #expect(try array.getValue(at: 2).getInt() == 3)
      }
    }
  }

  @Test
  func `promise race`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise1 = try JavaScriptPromise(runtime)
      let promise2 = try JavaScriptPromise(runtime)

      runtime.global().setProperty("p1", value: promise1.asValue())
      runtime.global().setProperty("p2", value: promise2.asValue())

      let promiseRace = try runtime.eval("Promise.race([globalThis.p1, globalThis.p2])").getPromise()

      // Resolve promise1 first
      promise1.resolve(JavaScriptValue(runtime, 42))

      let firstResult = try await promiseRace.await()
      #expect(firstResult.getInt() == 42)
    }
  }

  @Test
  func `wrapped promise is marked as deferred`() throws {
    let runtime = JavaScriptRuntime()
    let promise = try runtime.eval("Promise.resolve(42)").getPromise()

    #expect(promise.isDeferred == false)
  }

  // MARK: - Long-lived object registration

  @Test
  func `deferred promise registers as a long-lived object`() throws {
    let runtime = JavaScriptRuntime()
    #expect(runtime.longLivedObjects.count == 0)

    let promise = try JavaScriptPromise(runtime)
    _ = promise.isDeferred

    #expect(runtime.longLivedObjects.count == 1)
  }

  @Test
  func `wrapping an existing promise registers to own its object`() throws {
    let runtime = JavaScriptRuntime()
    let promise = try runtime.eval("Promise.resolve(42)").getPromise()
    #expect(promise.isDeferred == false)

    // Even a wrapped promise owns a JSI object that must not be released against a freed runtime,
    // so it registers to have that object swept at teardown.
    #expect(runtime.longLivedObjects.count == 1)
  }

  @Test
  func `settling keeps the promise registered while the wrapper is alive`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)
      #expect(runtime.longLivedObjects.count == 1)

      promise.resolve(JavaScriptValue(runtime, 42))
      _ = try await promise.await()

      // Settling releases the resolve/reject functions, but the state stays registered so it continues
      // to own the promise object for as long as the wrapper is alive (it is only deregistered when the
      // wrapper is dropped, see the tests below, or by the teardown sweep).
      #expect(promise.isDeferred == false)
      #expect(try await runtime.execute { runtime.longLivedObjects.count } == 1)
    }
  }

  @Test
  func `dropping a settled promise deregisters its state`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      do {
        let promise = try JavaScriptPromise(runtime)
        promise.resolve(JavaScriptValue(runtime, 42))
        _ = try await promise.await()
        #expect(try await runtime.execute { runtime.longLivedObjects.count } == 1)
        // Leaving the scope drops the last owner of the wrapper.
      }

      // Dropping the wrapper deregisters its state and releases the promise object, so a stream of
      // short-lived promises doesn't pin their objects (and resolution values) until teardown.
      #expect(try await runtime.execute { runtime.longLivedObjects.count } == 0)
    }
  }

  @Test
  func `dropping an unsettled promise deregisters its state`() throws {
    let runtime = JavaScriptRuntime()

    do {
      let promise = try JavaScriptPromise(runtime)
      #expect(promise.isDeferred == true)
      #expect(runtime.longLivedObjects.count == 1)
      // The promise is never settled; dropping the wrapper here is the only owner going away.
    }

    // Even an unsettled promise releases its state when its wrapper is dropped: nothing outside can
    // settle it anymore, so keeping it registered would only pin the object until teardown.
    #expect(runtime.longLivedObjects.count == 0)
  }

  @Test
  func `dropping a wrapped promise deregisters its state`() throws {
    let runtime = JavaScriptRuntime()

    do {
      let promise = try runtime.eval("Promise.resolve(42)").getPromise()
      #expect(promise.isDeferred == false)
      #expect(runtime.longLivedObjects.count == 1)
    }

    #expect(runtime.longLivedObjects.count == 0)
  }

  @Test
  func `an unsettled deferred promise is released by the teardown sweep`() throws {
    let runtime = JavaScriptRuntime()
    let promise = try JavaScriptPromise(runtime)
    #expect(runtime.longLivedObjects.count == 1)

    // The promise is never settled; the runtime's teardown sweep must release its long-lived state.
    runtime.longLivedObjects.clear()

    #expect(runtime.longLivedObjects.count == 0)
    // After the sweep the settle functions are released, so it can no longer be settled.
    #expect(promise.isDeferred == false)
  }

  @Test
  func `an unsettled deferred promise outliving its runtime does not crash on teardown`() throws {
    // Reproduces the shape of the promise-teardown crash (#47454): a deferred promise is still in
    // flight when its runtime is torn down. Before the state was owned by the runtime's
    // `LongLivedObjectCollection`, its JSI values were released after the Hermes runtime was already
    // destroyed, a use-after-free. Now the runtime's teardown sweep releases the state on the JS
    // thread while the runtime is still valid.
    var promise: JavaScriptPromise? = nil

    do {
      let runtime = JavaScriptRuntime()
      promise = try JavaScriptPromise(runtime)
      #expect(promise?.isDeferred == true)
      // Leaving the scope releases the runtime while the promise is still unsettled. Its teardown
      // sweep must release the promise's state before Hermes is destroyed.
    }

    // Dropping the promise wrapper here must not touch a freed runtime. This is the crash point in
    // #47454; reaching the end of the test without a crash is the assertion.
    promise = nil
  }

  @Test(.timeLimit(.minutes(1)))
  func `awaiting a promise whose runtime is gone throws RuntimeLostError`() async throws {
    var promise: JavaScriptPromise? = nil
    do {
      let runtime = JavaScriptRuntime()
      promise = try JavaScriptPromise(runtime)
    }
    await #expect(throws: JavaScriptCallback.RuntimeLostError.self) {
      _ = try await promise?.await()
    }
    promise = nil
  }

  @Test
  func `a resolve queued before the runtime goes away is dropped`() async throws {
    let testRuntime = await ReleasableTestRuntime()
    let promise = try await testRuntime.scheduler.runIsolated {
      UncheckedSendable(value: try JavaScriptPromise(testRuntime.runtime!))
    }
    let flag = EncodeFlag()

    await testRuntime.releaseRuntime(afterQueueing: {
      promise.value.resolve(FlaggingEncodable(flag: flag))
    })

    #expect(flag.isEncoded == false)
    await testRuntime.tearDown()
  }

  @Test
  func `the teardown sweep releases the value of an awaited promise`() async throws {
    // The receiver keeps the settled value so a later `await()` can read it again. It must not keep
    // it past the runtime's teardown sweep: a value destroyed after its runtime is a use-after-free.
    // The runtime work stays on the scheduler's thread, which owns the runtime.
    let testRuntime = await TestRuntimeScheduler().makeRuntime()
    let (promise, weakObject) = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      let promise = try JavaScriptPromise(runtime)
      let object = runtime.createObject()
      let weakObject = object.createWeak()
      promise.resolve(object.asValue())
      return (UncheckedSendable(value: promise), UncheckedSendable(value: weakObject))
    }
    // Moved into a ref, so the awaited value is released on the runtime's thread below.
    let awaited = try await promise.value.await().ref()

    let isCollected = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      awaited.release()
      runtime.longLivedObjects.clear()
      let isCollected = { weakObject.value.lock() == nil }
      runtime.collectGarbage(until: isCollected)
      return isCollected()
    }
    #expect(isCollected)
  }

  @Test
  func `awaiting a thenable that fulfills with zero arguments returns undefined`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let thenable = try runtime.eval("({ then(resolve) { resolve(); } })").getObject()
      let promise = try JavaScriptPromise(runtime, thenable)
      let result = try await promise.await()
      #expect(result.isUndefined() == true)
    }
  }

  @Test
  func `awaiting a thenable that rejects with zero arguments throws`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let thenable = try runtime.eval("({ then(_, reject) { reject(); } })").getObject()
      let promise = try JavaScriptPromise(runtime, thenable)
      await #expect(throws: JavaScriptError.self) {
        _ = try await promise.await()
      }
    }
  }

  @Test
  func `awaiting a pending promise concurrently delivers the value to all callers`() async throws {
    let testRuntime = await TestRuntimeScheduler().makeRuntime()
    let thenInstalled = DispatchSemaphore(value: 0)
    let thenCallCount = ThreadCounter()
    let (promise, resolveFn) = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      try runtime.eval(
        """
        globalThis.pendingObj = { value: 42 };
        globalThis.rawPromise = new Promise((resolve) => {
          globalThis.resolvePending = () => resolve(globalThis.pendingObj);
        });
        """
      )
      let rawPromise = try runtime.global().getPropertyAsObject("rawPromise")
      let originalThen = try rawPromise.getPropertyAsFunction("then").ref()
      let wrappedThen = runtime.createFunction("then") { this, arguments, result, runtime in
        thenCallCount.increment()
        defer { thenInstalled.signal() }
        let fn = originalThen.withUnwrappedValue { $0.asValue().getFunction() }!
        result.emplace(try fn.call(this: this.getObject(in: runtime), arguments: arguments))
      }
      rawPromise.setProperty("then", value: wrappedThen.asValue())
      let promise = try JavaScriptPromise(runtime, rawPromise)
      let resolveFn = try runtime.global().getPropertyAsFunction("resolvePending").ref()
      return (UncheckedSendable(value: promise), resolveFn)
    }

    let first = Task {
      try await promise.value.await().ref()
    }
    let second = Task {
      try await promise.value.await().ref()
    }

    // Wait until `then` has been installed and both tasks have had a chance to queue their `await`.
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      DispatchQueue.global().async {
        thenInstalled.wait()
        continuation.resume()
      }
    }
    try await testRuntime.scheduler.runIsolated {
      _ = try resolveFn.take().call()
    }

    let firstRef = try await first.value
    let secondRef = try await second.value
    try await testRuntime.scheduler.runIsolated {
      let firstVal: JavaScriptValue = try firstRef.take()
      let secondVal: JavaScriptValue = try secondRef.take()
      #expect(firstVal.getObject().getProperty("value").getInt() == 42)
      #expect(secondVal.getObject().getProperty("value").getInt() == 42)
      let isSameObject = firstVal.isEqual(to: secondVal)
      #expect(isSameObject)
    }
    #expect(thenCallCount.value == 1)
  }

  @Test
  func `awaiting a pending promise concurrently propagates rejection to all callers`() async throws {
    let testRuntime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await testRuntime.scheduler.runIsolated {
      UncheckedSendable(value: try JavaScriptPromise(testRuntime.runtime))
    }

    struct ConcurrentRejectionError: Error {}

    let first = Task {
      try await promise.value.await().ref()
    }
    let second = Task {
      try await promise.value.await().ref()
    }

    // Give both tasks a turn on the JS thread before rejecting.
    await testRuntime.scheduler.run {}
    await testRuntime.scheduler.run {}
    promise.value.reject(ConcurrentRejectionError())

    await #expect(throws: Error.self) {
      _ = try await first.value
    }
    await #expect(throws: Error.self) {
      _ = try await second.value
    }
  }

  @Test(.timeLimit(.minutes(1)))
  func `tearing down the runtime while awaiting a pending promise throws RuntimeLostError`() async throws {
    let testRuntime = await ReleasableTestRuntime()
    let thenInstalled = DispatchSemaphore(value: 0)
    let promise = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime!
      let thenable = runtime.createObject()
      let then = runtime.createFunction("then") { _, _, _, _ in
        thenInstalled.signal()
      }
      thenable.setProperty("then", value: then.asValue())
      return UncheckedSendable(value: try JavaScriptPromise(runtime, thenable))
    }

    let awaiting = Task {
      try await promise.value.await().ref()
    }

    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      DispatchQueue.global().async {
        thenInstalled.wait()
        continuation.resume()
      }
    }
    await testRuntime.tearDown()

    await #expect(throws: JavaScriptCallback.RuntimeLostError.self) {
      _ = try await awaiting.value
    }
  }

  @Test
  func `resolve with JavaScriptValue releases value on teardown if task is dropped`() async throws {
    let holder = HeldTaskScheduler()
    let testRuntime = await ReleasableTestRuntime(
      schedulerPointer: holder.opaquePointer,
      dispatch: holdOnTestRuntime
    )
    defer {
      holder.dropAll()
    }
    let (promise, isCollected) = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime!
      let promise = try JavaScriptPromise(runtime)
      let weakObject: JavaScriptWeakObject
      do {
        let object = runtime.createObject()
        weakObject = object.createWeak()
        // Queued on the holding dispatch, so the settle closure stays alive without running.
        promise.resolve(object.asValue())
      }
      runtime.longLivedObjects.clear()
      let isCollected = { weakObject.lock() == nil }
      runtime.collectGarbage(until: isCollected)
      return (UncheckedSendable(value: promise), isCollected())
    }
    #expect(isCollected)
    await testRuntime.tearDown()
    // Dropping the held closure after the runtime is gone must not touch a freed runtime.
    holder.dropAll()
    withExtendedLifetime(promise) {}
    withExtendedLifetime(holder) {}
  }

  @Test
  func `resolve with a JavaScriptRef releases its value on teardown if the task is dropped`() async throws {
    let holder = HeldTaskScheduler()
    let testRuntime = await ReleasableTestRuntime(
      schedulerPointer: holder.opaquePointer,
      dispatch: holdOnTestRuntime
    )
    defer {
      holder.dropAll()
    }
    let (promise, isCollected) = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime!
      let promise = try JavaScriptPromise(runtime)
      let weakObject: JavaScriptWeakObject
      do {
        let object = runtime.createObject()
        weakObject = object.createWeak()
        // A `JavaScriptRef` goes through the `JavaScriptRepresentable` overload.
        promise.resolve(object.asValue().ref())
      }
      runtime.longLivedObjects.clear()
      let isCollected = { weakObject.lock() == nil }
      runtime.collectGarbage(until: isCollected)
      return (UncheckedSendable(value: promise), isCollected())
    }
    #expect(isCollected)
    await testRuntime.tearDown()
    holder.dropAll()
    withExtendedLifetime(promise) {}
    withExtendedLifetime(holder) {}
  }

  @Test
  func `reject with an error that holds a JavaScript error releases it on teardown if the task is dropped`()
    async throws
  {
    let holder = HeldTaskScheduler()
    let testRuntime = await ReleasableTestRuntime(
      schedulerPointer: holder.opaquePointer,
      dispatch: holdOnTestRuntime
    )
    defer {
      holder.dropAll()
    }
    let (promise, isCollected) = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime!
      let promise = try JavaScriptPromise(runtime)
      let weakObject: JavaScriptWeakObject
      do {
        let object = runtime.createObject()
        weakObject = object.createWeak()
        // The JavaScript error is the cause of another error, as a module exception can hold it.
        promise.reject(WrappingError(cause: JavaScriptError(runtime, value: object.asValue())))
      }
      runtime.longLivedObjects.clear()
      let isCollected = { weakObject.lock() == nil }
      runtime.collectGarbage(until: isCollected)
      return (UncheckedSendable(value: promise), isCollected())
    }
    #expect(isCollected)
    await testRuntime.tearDown()
    holder.dropAll()
    withExtendedLifetime(promise) {}
    withExtendedLifetime(holder) {}
  }

  @Test
  func `the teardown sweep releases the error of an awaited rejected promise`() async throws {
    // Same guarantee for rejections: `DeferredPromise` caches the `JavaScriptError` (`jsi::JSError`),
    // so `allowRelease()` must release it via `releaseOnTeardown()` before the runtime goes away.
    let testRuntime = await TestRuntimeScheduler().makeRuntime()
    let (promise, weakObject) = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      let promise = try JavaScriptPromise(runtime)
      let object = runtime.createObject()
      let weakObject = object.createWeak()
      promise.reject(JavaScriptError(runtime, value: object.asValue()))
      return (UncheckedSendable(value: promise), UncheckedSendable(value: weakObject))
    }

    do {
      _ = try await promise.value.await()
    } catch {
      // Drop the caught `JavaScriptError` on the JS thread so only `DeferredPromise` could still pin it.
      let caught = error
      try await testRuntime.scheduler.runIsolated {
        _ = caught
      }
    }

    let isCollected = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      runtime.longLivedObjects.clear()
      let isCollected = { weakObject.value.lock() == nil }
      runtime.collectGarbage(until: isCollected)
      return isCollected()
    }
    #expect(isCollected)
  }

  @Test
  func `queued on-thread resolves with JS objects do not crash when runtime tears down before tasks drop`() throws {
    let holder = HeldTaskScheduler()
    try withExtendedLifetime(holder) {
      var promise: JavaScriptPromise?
      do {
        let baseRuntime = JavaScriptRuntime()
        let schedulerRuntime = baseRuntime.withUnsafePointee { pointer in
          JavaScriptRuntime(
            unsafePointer: pointer,
            scheduler: holder.opaquePointer,
            dispatchTask: unsafeBitCast(holdOnTestRuntime, to: UnsafeRawPointer.self)
          )
        }
        let deferred = try JavaScriptPromise(schedulerRuntime)
        // Queue two pointer-bearing JS objects on the JS thread, so `PendingSettlePayloads` holds one in its
        // slot and one in its overflow array before Hermes is destroyed.
        deferred.resolve(schedulerRuntime.createObject().asValue())
        deferred.resolve(schedulerRuntime.createObject().asValue())
        #expect(holder.count == 2)
        promise = consume deferred
      }
      // Hermes is now destroyed; dropping the queued closures and the wrapper must not touch freed memory.
      holder.dropAll()
      #expect(promise?.isDeferred == false)
      promise = nil
    }
  }

  @Test
  func `queued off-thread resolve with a JS object does not crash when runtime tears down before task drops`() throws {
    let holder = HeldTaskScheduler()
    try withExtendedLifetime(holder) {
      var promiseBox: UncheckedSendable<JavaScriptPromise>?
      do {
        let baseRuntime = JavaScriptRuntime()
        let schedulerRuntime = baseRuntime.withUnsafePointee { pointer in
          JavaScriptRuntime(
            unsafePointer: pointer,
            scheduler: holder.opaquePointer,
            dispatchTask: unsafeBitCast(holdOnTestRuntime, to: UnsafeRawPointer.self)
          )
        }
        let box = UncheckedSendable(value: try JavaScriptPromise(schedulerRuntime))
        let objectRef = schedulerRuntime.createObject().asValue().ref()
        let queued = DispatchSemaphore(value: 0)
        Thread.detachNewThread {
          if let value = objectRef.take() {
            box.value.resolve(value)
          }
          queued.signal()
        }
        queued.wait()
        #expect(holder.count == 1)
        promiseBox = box
      }
      // Hermes is now destroyed; `allowRelease()` must have released the off-thread ref first.
      holder.dropAll()
      #expect(promiseBox?.value.isDeferred == false)
      promiseBox = nil
    }
  }

  @Test
  func `queued on-thread and off-thread rejects with JSI errors do not crash on teardown`() throws {
    let holder = HeldTaskScheduler()
    try withExtendedLifetime(holder) {
      var onThreadBox: UncheckedSendable<JavaScriptPromise>?
      var offThreadBox: UncheckedSendable<JavaScriptPromise>?
      var cppErrorBox: UncheckedSendable<JavaScriptPromise>?
      do {
        let baseRuntime = JavaScriptRuntime()
        let schedulerRuntime = baseRuntime.withUnsafePointee { pointer in
          JavaScriptRuntime(
            unsafePointer: pointer,
            scheduler: holder.opaquePointer,
            dispatchTask: unsafeBitCast(holdOnTestRuntime, to: UnsafeRawPointer.self)
          )
        }
        let onThreadPromise = UncheckedSendable(value: try JavaScriptPromise(schedulerRuntime))
        let offThreadPromise = UncheckedSendable(value: try JavaScriptPromise(schedulerRuntime))
        let cppErrorPromise = UncheckedSendable(value: try JavaScriptPromise(schedulerRuntime))
        do {
          let onThreadError = JavaScriptError(schedulerRuntime, value: schedulerRuntime.createObject().asValue())
          onThreadPromise.value.reject(onThreadError)

          // The thread takes the error out before it signals, so it doesn't keep the error after the runtime
          // is gone.
          let offThreadError = ErrorHandOff(
            JavaScriptError(schedulerRuntime, value: schedulerRuntime.createObject().asValue())
          )
          let queued = DispatchSemaphore(value: 0)
          Thread.detachNewThread {
            if let error = offThreadError.take() {
              offThreadPromise.value.reject(error)
            }
            queued.signal()
          }
          queued.wait()

          // `JavaScriptFunction.call()` throws a `JavaScriptError` carrying the engine's `jsi::JSError`.
          let thrower = try schedulerRuntime.eval("(() => { throw new Error('cpp boom'); })").getFunction()
          var caughtCppError: (any Error)?
          do {
            _ = try thrower.call()
          } catch {
            caughtCppError = error
          }
          let cppError = try #require(caughtCppError)
          #expect(cppError is JavaScriptError)
          cppErrorPromise.value.reject(cppError)
        }
        #expect(holder.count == 3)
        onThreadBox = onThreadPromise
        offThreadBox = offThreadPromise
        cppErrorBox = cppErrorPromise
      }
      // Hermes is now destroyed; dropping the queued rejection closures must not run `~JSError()` on freed memory.
      holder.dropAll()
      #expect(onThreadBox?.value.isDeferred == false)
      #expect(offThreadBox?.value.isDeferred == false)
      #expect(cppErrorBox?.value.isDeferred == false)
      onThreadBox = nil
      offThreadBox = nil
      cppErrorBox = nil
    }
  }

  @Test
  func `duplicate on-thread resolves untrack and release overflow JS object values`() async throws {
    let testRuntime = await TestRuntimeScheduler().makeRuntime()
    let (promise, weakSecond) = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      let promise = try JavaScriptPromise(runtime)
      let first = runtime.createObject()
      first.setProperty("id", value: 1)
      let second = runtime.createObject()
      second.setProperty("id", value: 2)
      let weakSecond = second.createWeak()
      // Both calls queue on the JS thread before the first settle runs, exercising overflow tracking.
      promise.resolve(first.asValue())
      promise.resolve(second.asValue())
      return (UncheckedSendable(value: promise), UncheckedSendable(value: weakSecond))
    }

    let awaited = try await promise.value.await().ref()
    let (firstId, secondCollected) = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      let id = try awaited.take().getObject().getProperty("id").getInt()
      let isCollected = { weakSecond.value.lock() == nil }
      runtime.collectGarbage(until: isCollected)
      return (id, isCollected())
    }
    #expect(firstId == 1)
    #expect(secondCollected)
  }

  @Test(.timeLimit(.minutes(1)))
  func `teardown sweep marks non-owning wrapper scheduler dead when wrapper outlives Hermes`() async throws {
    var nonOwning: JavaScriptRuntime?
    var promise: JavaScriptPromise?
    do {
      let baseRuntime = JavaScriptRuntime()
      let wrapper = baseRuntime.withUnsafePointee { pointer in
        JavaScriptRuntime(unsafePointer: pointer)
      }
      promise = try JavaScriptPromise(wrapper)
      nonOwning = wrapper
    }
    // `baseRuntime` (Hermes) is now destroyed while `nonOwning` is still referenced.
    let deadWrapper = try #require(nonOwning)

    // Still on the creation thread: inline JS-thread scheduler guards must reject work even though
    // `deadWrapper.handle` stays attached until `deadWrapper` deallocates.
    func checkInlineGuards(_ wrapper: JavaScriptRuntime) {
      #expect(throws: JavaScriptCallback.RuntimeLostError.self) {
        _ = try wrapper.execute { () throws -> Int in
          1
        }
      }
      let flag = ThreadFlag()
      wrapper.runOrSchedule {
        flag.value = true
      }
      wrapper.schedule {
        flag.value = true
      }
      #expect(flag.value == nil)
    }
    checkInlineGuards(deadWrapper)

    await #expect(throws: JavaScriptCallback.RuntimeLostError.self) {
      _ = try await deadWrapper.execute { () async throws -> Int in
        1
      }
    }
    await #expect(throws: JavaScriptCallback.RuntimeLostError.self) {
      _ = try await promise?.await()
    }
    promise = nil
    nonOwning = nil
  }

  @Test(.timeLimit(.minutes(1)))
  func `teardown sweep releases settled handles when a custom thenable invokes callbacks twice`() async throws {
    // Fulfilled twice while a second `await()` keeps a strong reference to `firstSettled.kept`
    // in a held scheduler task across teardown.
    do {
      let holder = HeldTaskScheduler()
      let testRuntime = await ReleasableTestRuntime(
        schedulerPointer: holder.opaquePointer,
        dispatch: holdOnTestRuntime
      )
      defer {
        holder.dropAll()
      }
      let (promise, weakFirst) = try await testRuntime.scheduler.runIsolated {
        let runtime = testRuntime.runtime!
        let first = runtime.createObject()
        first.setProperty("tag", value: "first")
        let second = runtime.createObject()
        second.setProperty("tag", value: "second")
        let weakFirst = first.createWeak().ref()
        let firstRef = first.asValue().ref()
        let secondRef = second.asValue().ref()
        let thenable = runtime.createObject()
        let then = runtime.createFunction("then") { _, arguments, _, _ in
          _ = try arguments[0].getFunction().call(argumentCount: 1) { buffer, _ in
            buffer.emplace(firstRef.asValue(), at: 0)
          }
          _ = try arguments[0].getFunction().call(argumentCount: 1) { buffer, _ in
            buffer.emplace(secondRef.asValue(), at: 0)
          }
          firstRef.release()
          secondRef.release()
        }
        thenable.setProperty("then", value: then.asValue())
        return (UncheckedSendable(value: try JavaScriptPromise(runtime, thenable)), weakFirst)
      }

      // First `await()` queues `then` installation on `holder`; flush it on the JS thread.
      let firstAwait = Task.detached {
        try await promise.value.await().ref()
      }
      let installQueued = await testRuntime.scheduler.run {
        let queued = holder.waitUntilCount(1)
        holder.runAll()
        return queued
      }
      try #require(installQueued)
      let awaited = try await firstAwait.value

      // Second `await()` queues a clone task on `holder` that retains `firstSettled.kept`.
      let secondAwait = Task.detached {
        try await promise.value.await().ref()
      }
      let cloneQueued = await testRuntime.scheduler.run {
        holder.waitUntilCount(1)
      }
      try #require(cloneQueued)

      let (tag, isCollected) = try await testRuntime.scheduler.runIsolated {
        let runtime = testRuntime.runtime!
        let tag = try awaited.take().getObject().getProperty("tag").getString()
        runtime.longLivedObjects.clear()
        let isCollected = {
          weakFirst.withUnwrappedValue { $0.lock() == nil } ?? false
        }
        runtime.collectGarbage(until: isCollected)
        let result = isCollected()
        weakFirst.release()
        return (tag, result)
      }
      #expect(tag == "first")
      #expect(isCollected)

      await testRuntime.tearDown()
      holder.dropAll()
      await #expect(throws: JavaScriptCallback.RuntimeLostError.self) {
        _ = try await secondAwait.value
      }
      withExtendedLifetime(holder) {}
    }

    // Rejected then fulfilled: the ignored fulfillment must not retain its value.
    do {
      let testRuntime = await TestRuntimeScheduler().makeRuntime()
      let (promise, weakIgnored) = try await testRuntime.scheduler.runIsolated {
        let runtime = testRuntime.runtime
        let reason = runtime.createObject()
        let ignored = runtime.createObject()
        let weakIgnored = ignored.createWeak()
        let reasonRef = reason.asValue().ref()
        let ignoredRef = ignored.asValue().ref()
        let thenable = runtime.createObject()
        let then = runtime.createFunction("then") { _, arguments, _, _ in
          _ = try arguments[1].getFunction().call(argumentCount: 1) { buffer, _ in
            buffer.emplace(reasonRef.asValue(), at: 0)
          }
          _ = try arguments[0].getFunction().call(argumentCount: 1) { buffer, _ in
            buffer.emplace(ignoredRef.asValue(), at: 0)
          }
          reasonRef.release()
          ignoredRef.release()
        }
        thenable.setProperty("then", value: then.asValue())
        return (
          UncheckedSendable(value: try JavaScriptPromise(runtime, thenable)),
          UncheckedSendable(value: weakIgnored)
        )
      }

      do {
        _ = try await promise.value.await()
      } catch {
        let caught = error
        try await testRuntime.scheduler.runIsolated {
          _ = caught
        }
      }

      let collectedBeforeSweep = try await testRuntime.scheduler.runIsolated {
        let runtime = testRuntime.runtime
        let isCollected = { weakIgnored.value.lock() == nil }
        runtime.collectGarbage(until: isCollected)
        return isCollected()
      }
      #expect(collectedBeforeSweep)
    }

    // Rejected twice
    do {
      let testRuntime = await TestRuntimeScheduler().makeRuntime()
      let (promise, weakFirst) = try await testRuntime.scheduler.runIsolated {
        let runtime = testRuntime.runtime
        let first = runtime.createObject()
        let second = runtime.createObject()
        let weakFirst = first.createWeak()
        let firstRef = first.asValue().ref()
        let secondRef = second.asValue().ref()
        let thenable = runtime.createObject()
        let then = runtime.createFunction("then") { _, arguments, _, _ in
          _ = try arguments[1].getFunction().call(argumentCount: 1) { buffer, _ in
            buffer.emplace(firstRef.asValue(), at: 0)
          }
          _ = try arguments[1].getFunction().call(argumentCount: 1) { buffer, _ in
            buffer.emplace(secondRef.asValue(), at: 0)
          }
        }
        thenable.setProperty("then", value: then.asValue())
        return (UncheckedSendable(value: try JavaScriptPromise(runtime, thenable)), UncheckedSendable(value: weakFirst))
      }

      do {
        _ = try await promise.value.await()
      } catch {
        let caught = error
        try await testRuntime.scheduler.runIsolated {
          _ = caught
        }
      }

      let isCollected = try await testRuntime.scheduler.runIsolated {
        let runtime = testRuntime.runtime
        runtime.longLivedObjects.clear()
        let isCollected = { weakFirst.value.lock() == nil }
        runtime.collectGarbage(until: isCollected)
        return isCollected()
      }
      #expect(isCollected)
    }
  }

  @Test(.timeLimit(.minutes(1)))
  func `awaiting a promise after the teardown sweep throws RuntimeLostError`() async throws {
    // First await after sweep
    do {
      let runtime = JavaScriptRuntime()
      let promise = try JavaScriptPromise(runtime)
      runtime.longLivedObjects.clear()
      await #expect(throws: JavaScriptCallback.RuntimeLostError.self) {
        _ = try await promise.await()
      }
    }

    // Second await on an already-rejected promise after sweep
    do {
      let testRuntime = await TestRuntimeScheduler().makeRuntime()
      let promise = try await testRuntime.scheduler.runIsolated {
        let runtime = testRuntime.runtime
        let promise = try JavaScriptPromise(runtime)
        promise.reject(JavaScriptError(runtime, message: "boom"))
        return UncheckedSendable(value: promise)
      }
      do {
        _ = try await promise.value.await()
      } catch {
        let caught = error
        try await testRuntime.scheduler.runIsolated {
          _ = caught
        }
      }
      try await testRuntime.scheduler.runIsolated {
        testRuntime.runtime.longLivedObjects.clear()
      }
      await #expect(throws: JavaScriptCallback.RuntimeLostError.self) {
        _ = try await promise.value.await()
      }
    }
  }

  @Test
  func `resolving with a thenable whose then getter reads isDeferred does not trap`() throws {
    let runtime = JavaScriptRuntime()
    let promiseRef = try JavaScriptPromise(runtime).ref()
    var seenDeferred: Bool?
    let checkDeferred = runtime.createFunction("checkDeferred") { _, _, _, _ in
      seenDeferred = promiseRef.withUnwrappedValue { $0.isDeferred }
    }
    runtime.global().setProperty("checkDeferred", value: checkDeferred)
    let thenable = try runtime.eval(
      """
      ({
        get then() {
          checkDeferred();
          return undefined;
        }
      })
      """
    )

    promiseRef.withUnwrappedValue { $0.resolve(thenable.copy()) }
    #expect(seenDeferred == false)
  }

  @Test
  func `throwing custom rejecter does not leak CppError into subsequent JSI calls`() throws {
    struct TestError: Error {}
    let runtime = JavaScriptRuntime()
    try runtime.eval(
      """
      const NativePromise = globalThis.Promise;
      globalThis.Promise = function ThrowingRejectPromise(executor) {
        executor(() => {}, () => { throw new Error('rejecter boom'); });
        return new NativePromise(() => {});
      };
      """
    )

    let promise = try JavaScriptPromise(runtime)
    promise.reject(TestError())

    // Must not surface the discarded rejecter exception from thread-local CppError storage.
    #expect(try runtime.eval("1 + 1").getInt() == 2)
  }

  @Test
  func `deferred promise construction rejects non-function Promise and recovers from throwing constructor`()
    async throws
  {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      try runtime.eval(
        """
        globalThis.SavedNativePromise = globalThis.Promise;
        globalThis.Promise = {};
        """
      )
      #expect(throws: Error.self) {
        _ = try JavaScriptPromise(runtime)
      }
      // Dropping the thrown `JavaScriptError` on the JS thread batches its deregistration through
      // `scheduleRelease`, so wait for the batch to drain before asserting the collection is empty.
      try await waitUntilLongLivedObjectsCount(0, in: runtime)

      // Custom constructor that invokes executor and then throws must restore slots and register nothing.
      try runtime.eval(
        """
        globalThis.Promise = function ThrowingPromise(executor) {
          executor(() => {}, () => {});
          throw new Error('ctor boom');
        };
        """
      )
      #expect(throws: Error.self) {
        _ = try JavaScriptPromise(runtime)
      }
      try await waitUntilLongLivedObjectsCount(0, in: runtime)

      // Restoring Promise must allow subsequent deferred promises to capture their own handles cleanly.
      try runtime.eval("globalThis.Promise = globalThis.SavedNativePromise;")
      let promise = try JavaScriptPromise(runtime)
      promise.resolve(7)
      #expect(try await promise.await().getInt() == 7)
    }
  }

  @Test
  func `throwing or non-callable custom resolver falls back to rejecter without leaking CppError`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      // Throwing resolver rejects with the resolver's error.
      try runtime.eval(
        """
        const NativePromise = globalThis.Promise;
        globalThis.Promise = function (executor) {
          return new NativePromise((_, reject) => {
            executor(() => { throw new Error('resolver boom'); }, reject);
          });
        };
        """
      )
      let throwingResolverPromise = try JavaScriptPromise(runtime)
      throwingResolverPromise.resolve(1)
      let resolverError = await #expect(throws: JavaScriptError.self) {
        _ = try await throwingResolverPromise.await()
      }
      let thrownResolver = try #require(resolverError)
      let resolverMessage = try await runtime.execute {
        thrownResolver.toValue().getObject().getProperty("message").getString()
      }
      #expect(resolverMessage == "resolver boom")

      // Non-callable resolver rejects via rejecter.
      let nonCallablePromise = try await runtime.execute {
        try runtime.eval(
          """
          const NativePromise2 = globalThis.Promise;
          globalThis.Promise = function (executor) {
            return new NativePromise2((_, reject) => {
              executor(123, reject);
            });
          };
          """
        )
        let promise = try JavaScriptPromise(runtime)
        promise.resolve(1)
        return UncheckedSendable(value: promise)
      }
      await #expect(throws: JavaScriptError.self) {
        _ = try await nonCallablePromise.value.await()
      }

      // Both resolver and rejecter throwing must not poison TLS CppError for subsequent JSI calls.
      let bothThrowingPromise = try await runtime.execute {
        try runtime.eval(
          """
          globalThis.Promise = function (executor) {
            executor(
              () => { throw new Error('res boom'); },
              () => { throw new Error('rej boom'); }
            );
            return {};
          };
          """
        )
        let promise = try JavaScriptPromise(runtime)
        promise.resolve(1)
        return UncheckedSendable(value: promise)
      }
      // Runs on the FIFO scheduler after the queued `resolve(1)` and its throwing rejecter fallback.
      let sum = try await runtime.execute {
        return try runtime.eval("1 + 1").getInt()
      }
      let isStillDeferred = bothThrowingPromise.value.isDeferred
      #expect(!isStillDeferred)
      #expect(sum == 2)
    }
  }

  @Test
  func `reject promise with non-ASCII and empty JavaScriptThrowable fields and throwing code setter`() async throws {
    struct CodedError: JavaScriptThrowable {
      var message: String
      var code: String
    }

    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let unicodePromise = try JavaScriptPromise(runtime)
      unicodePromise.reject(CodedError(message: "błąd 🚀", code: "ERR_ŻÓŁĆ"))
      let unicodeError = try #require(
        await #expect(throws: JavaScriptError.self) {
          _ = try await unicodePromise.await()
        }
      )
      try await runtime.execute {
        let obj = unicodeError.toValue().getObject()
        #expect(obj.getProperty("message").getString() == "błąd 🚀")
        #expect(obj.getProperty("code").getString() == "ERR_ŻÓŁĆ")
      }

      let emptyPromise = try await runtime.execute {
        let promise = try JavaScriptPromise(runtime)
        promise.reject(CodedError(message: "", code: ""))
        return UncheckedSendable(value: promise)
      }
      let emptyError = try #require(
        await #expect(throws: JavaScriptError.self) {
          _ = try await emptyPromise.value.await()
        }
      )
      try await runtime.execute {
        let obj = emptyError.toValue().getObject()
        #expect(obj.getProperty("message").getString() == "")
        #expect(obj.getProperty("code").isUndefined() == true)
      }

      // Throwing setter on `Error.prototype.code` must stay contained inside `createErrorValueWithCode`.
      let setterPromise = try await runtime.execute {
        try runtime.eval(
          """
          Object.defineProperty(Error.prototype, 'code', {
            configurable: true,
            set() { throw new Error('setter boom'); }
          });
          """
        )
        let promise = try JavaScriptPromise(runtime)
        promise.reject(CodedError(message: "with bad setter", code: "ERR_SETTER"))
        return UncheckedSendable(value: promise)
      }
      let setterError = try #require(
        await #expect(throws: JavaScriptError.self) {
          _ = try await setterPromise.value.await()
        }
      )
      let sum = try await runtime.execute {
        let obj = setterError.toValue().getObject()
        #expect(obj.getProperty("message").getString() == "with bad setter")
        #expect(obj.getProperty("code").isUndefined() == true)
        return try runtime.eval("delete Error.prototype.code; 1 + 1").getInt()
      }
      #expect(sum == 2)
    }
  }

  @Test
  func `deferred promise slots reject cross-runtime and second executor invocations`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtimeA in
      let runtimeB = JavaScriptRuntime()
      try runtimeB.eval(
        """
        const NativeB = globalThis.Promise;
        globalThis.savedExecutorB = null;
        globalThis.Promise = function (executor) {
          globalThis.savedExecutorB = executor;
          return new NativeB(executor);
        };
        """
      )
      _ = try JavaScriptPromise(runtimeB)

      let invokeOtherRuntimeExecutor = runtimeA.createFunction("invokeOtherRuntimeExecutor") { _, _, _, _ in
        _ = try runtimeB.eval("globalThis.savedExecutorB(() => {}, () => {})")
      }
      runtimeA.global().setProperty("invokeOtherRuntimeExecutor", value: invokeOtherRuntimeExecutor)

      try runtimeA.eval(
        """
        const NativeA = globalThis.Promise;
        globalThis.Promise = function (executor) {
          // Cross-runtime call before the real executor runs must be ignored.
          invokeOtherRuntimeExecutor();
          const p = new NativeA(executor);
          // A second invocation on the same runtime must not overwrite captured handles.
          executor(() => {}, () => {});
          return p;
        };
        """
      )

      let promise = try JavaScriptPromise(runtimeA)
      promise.resolve(42)
      #expect(try await promise.await().getInt() == 42)
    }
  }

  @Test
  func `async function throwing a CppError rejects with the original JS error object`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      try runtime.eval(
        """
        globalThis.throwTagged = function () {
          const e = new Error('inner boom');
          e.code = 'ERR_INNER';
          throw e;
        };
        """
      )
      let throwTagged = try runtime.global().getPropertyAsFunction("throwTagged").ref()
      let fn = runtime.createAsyncFunction("failingAsync") { _, _, _ in
        _ = try throwTagged.withUnwrappedValue { try $0.call() }
        return { _ in .undefined() }
      }
      runtime.global().setProperty("failingAsync", value: fn)

      let value = try await runtime.evalAsync(
        """
        failingAsync().then(
          () => null,
          (e) => [e instanceof Error, e.message, e.code]
        )
        """
      ).ref()
      try await runtime.execute {
        let result = try value.take().getArray()
        #expect(result[0].getBool() == true)
        #expect(result[1].getString() == "inner boom")
        #expect(result[2].getString() == "ERR_INNER")
      }
    }
  }
}

private final class ThreadCounter: @unchecked Sendable {
  private let lock = NSLock()
  private var count = 0

  var value: Int {
    lock.withLock { count }
  }

  func increment() {
    lock.withLock { count += 1 }
  }
}

/// An error that holds another error, as a module exception holds its cause.
private struct WrappingError: Error {
  let cause: any Error
}

private func waitUntilLongLivedObjectsCount(
  _ expected: Int,
  in runtime: JavaScriptRuntime,
  sourceLocation: SourceLocation = #_sourceLocation
) async throws {
  let deadline = ContinuousClock.now + .seconds(5)
  var lastCount = -1
  while ContinuousClock.now < deadline {
    lastCount = try await runtime.execute { runtime.longLivedObjects.count }
    if lastCount == expected {
      return
    }
    try await Task.sleep(for: .milliseconds(5))
  }
  #expect(lastCount == expected, sourceLocation: sourceLocation)
}
