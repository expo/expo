// Copyright 2025-present 650 Industries. All rights reserved.

import Darwin
import ExpoModulesJSI
import Testing

@Suite
@JavaScriptActor
struct JavaScriptErrorTests {
  let runtime = JavaScriptRuntime()

  // MARK: - Basic error creation

  @Test
  func `creates error with message`() {
    let error = JavaScriptError(runtime, message: "Something went wrong")
    let value = error.toValue()

    #expect(value.isObject() == true)
    #expect(value.getObject().getProperty("message").getString() == "Something went wrong")
  }

  // MARK: - Wrapping an arbitrary JS value

  @Test
  func `wraps an arbitrary JS value as-is`() {
    // JavaScript can throw any value, not only `Error` instances. Wrapping such a value must
    // preserve it unchanged rather than minting a new `Error` object.
    let thrown = JavaScriptValue(runtime, "just a string")
    let error = JavaScriptError(runtime, value: thrown.copy())

    let wrapsThrown = error.toValue() == thrown
    #expect(wrapsThrown)
    #expect(error.toValue().getString() == "just a string")
  }

  // MARK: - JavaScriptThrowable conversion

  @Test
  func `creates error from throwable with message only`() {
    let throwable = SimpleError(message: "Test error")
    let error = JavaScriptError(runtime, from: throwable)
    let object = error.toValue().getObject()

    #expect(object.getProperty("message").getString() == "Test error")
    #expect(object.getProperty("code").isUndefined() == true)
  }

  @Test
  func `creates error from throwable with code`() {
    let throwable = CodedError(message: "Not found", code: "ERR_NOT_FOUND")
    let error = JavaScriptError(runtime, from: throwable)
    let object = error.toValue().getObject()

    #expect(object.getProperty("message").getString() == "Not found")
    #expect(object.getProperty("code").getString() == "ERR_NOT_FOUND")
  }

  @Test
  func `throwable error can be caught in JavaScript with code`() throws {
    let fn = runtime.createFunction("failing") { _, _, _, _ in
      let throwable = CodedError(message: "Boom", code: "ERR_BOOM")
      throw throwable
    }
    runtime.global().setProperty("failing", value: fn)

    let result = try runtime.eval(
      """
        try { failing(); null } catch (e) { [e.message, e.code] }
      """
    ).getArray()
    #expect(result[0].getString() == "Boom")
    #expect(result[1].getString() == "ERR_BOOM")
  }

  @Test
  func `throwing a JavaScriptError from a value throws that value to JavaScript`() throws {
    let fn = runtime.createFunction("failing") { _, _, _, runtime in
      // Throw a plain string, not an `Error` instance.
      throw JavaScriptError(runtime, value: JavaScriptValue(runtime, "just a string"))
    }
    runtime.global().setProperty("failing", value: fn)

    let result = try runtime.eval(
      """
        try { failing(); null } catch (e) { [typeof e, e instanceof Error, e] }
      """
    ).getArray()
    #expect(result[0].getString() == "string")
    #expect(result[1].getBool() == false)
    #expect(result[2].getString() == "just a string")
  }

  @Test
  func `async function rejecting with a JavaScriptError throws that value to JavaScript`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let fn = runtime.createAsyncFunction("failingAsync") { _, _, _ in
        // Throw a plain string, not an `Error` instance.
        throw JavaScriptError(runtime, value: JavaScriptValue(runtime, "just a string"))
      }
      runtime.global().setProperty("failingAsync", value: fn)

      let value = try await runtime.evalAsync(
        """
          failingAsync().then(
            () => null,
            (error) => [typeof error, error instanceof Error, error]
          )
        """
      ).ref()
      try await runtime.execute {
        let result = try value.take().getArray()
        #expect(result[0].getString() == "string")
        #expect(result[1].getBool() == false)
        #expect(result[2].getString() == "just a string")
      }
    }
  }

  @Test
  func `throwing a JavaScriptError preserves the thrown object's identity`() throws {
    // Stash an object in JS, then throw it from a host function. The caught value must be the very
    // same object reference, not a copy.
    let thrown = try runtime.eval("({ marker: 'unique' })")
    runtime.global().setProperty("thrown", value: thrown)

    let fn = runtime.createFunction("failing") { _, _, _, runtime in
      throw JavaScriptError(runtime, value: runtime.global().getProperty("thrown"))
    }
    runtime.global().setProperty("failing", value: fn)

    // JS observes the rejection as the same reference (`===`) and returns the caught value back out.
    let caught = try runtime.eval(
      """
        (function() {
          try { failing(); return null } catch (error) { return error }
        })()
      """
    )
    // Compare from Swift too: `==` is backed by `jsi::Value::strictEquals`, i.e. object identity.
    let caughtThrown = caught == thrown
    #expect(caughtThrown)
    #expect(caught.getObject().getProperty("marker").getString() == "unique")
  }

  @Test
  func `throwing a JavaScriptError from a proper Error reaches JavaScript as that Error`() throws {
    let fn = runtime.createFunction("failing") { _, _, _, runtime in
      let errorValue = JavaScriptError(runtime, message: "boom").toValue()
      throw JavaScriptError(runtime, value: errorValue)
    }
    runtime.global().setProperty("failing", value: fn)

    let result = try runtime.eval(
      """
        try { failing(); null } catch (error) { [error instanceof Error, error.message] }
      """
    ).getArray()
    #expect(result[0].getBool() == true)
    #expect(result[1].getString() == "boom")
  }

  @Test
  func `awaiting a value-rejected promise throws a JavaScriptError carrying that value`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      let promise = try JavaScriptPromise(runtime)
      promise.reject(JavaScriptError(runtime, value: JavaScriptValue(runtime, "just a string")))

      let error = await #expect(throws: JavaScriptError.self) {
        _ = try await promise.await()
      }
      #expect(try await runtime.execute { error?.toValue().getString() } == "just a string")
    }
  }

  @Test
  func `awaiting a promise rejected with a native error throws a generic Error`() async throws {
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      struct TestError: Error, CustomStringConvertible {
        var description: String { "native failure" }
      }
      let promise = try JavaScriptPromise(runtime)
      promise.reject(TestError())

      let error = await #expect(throws: JavaScriptError.self) {
        _ = try await promise.await()
      }
      let thrown = try #require(error)
      try await runtime.execute {
        let caught = thrown.toValue()
        #expect(caught.isObject() == true)
        #expect(caught.getObject().getProperty("message").getString() == "native failure")
      }
    }
  }

  // MARK: - JavaScriptError.from(_:in:) helper

  @Test
  func `from returns an existing JavaScriptError unchanged`() {
    // An existing `JavaScriptError` must be returned as the very same instance so its wrapped
    // value (which may be an arbitrary JS value) reaches JS unchanged.
    let original = JavaScriptError(runtime, value: JavaScriptValue(runtime, "just a string"))
    let result = JavaScriptError.from(original, in: runtime)

    #expect(result === original)
    #expect(result.toValue().getString() == "just a string")
  }

  @Test
  func `from routes a JavaScriptThrowable through the code-preserving initializer`() {
    let throwable = CodedError(message: "Not found", code: "ERR_NOT_FOUND")
    let object = JavaScriptError.from(throwable, in: runtime).toValue().getObject()

    #expect(object.getProperty("message").getString() == "Not found")
    #expect(object.getProperty("code").getString() == "ERR_NOT_FOUND")
  }

  @Test
  func `from stringifies any other native error into a generic Error`() {
    struct TestError: Error, CustomStringConvertible {
      var description: String { "native failure" }
    }
    let object = JavaScriptError.from(TestError(), in: runtime).toValue().getObject()

    #expect(object.getProperty("message").getString() == "native failure")
    #expect(object.getProperty("code").isUndefined() == true)
  }

  @Test
  func `nested host function errors are independent`() throws {
    let outer = runtime.createFunction("outer") { _, _, _, runtime in
      // Call inner from JS, which throws; JS catches it, then we throw our own error.
      let innerResult = try runtime.eval(
        """
          try { inner(); 'no error' } catch (e) { e.message }
        """
      )
      #expect(innerResult.getString() == "inner boom")

      throw CodedError(message: "outer boom", code: "ERR_OUTER")
    }
    let inner = runtime.createFunction("inner") { _, _, _, _ in
      throw CodedError(message: "inner boom", code: "ERR_INNER")
    }

    runtime.global().setProperty("outer", value: outer)
    runtime.global().setProperty("inner", value: inner)

    let result = try runtime.eval(
      """
        try { outer(); null } catch (e) { [e.message, e.code] }
      """
    ).getArray()
    #expect(result[0].getString() == "outer boom")
    #expect(result[1].getString() == "ERR_OUTER")
  }

  @Test
  func `catching JS errors in Swift does not leak CppError allocations`() throws {
    let thrower = try runtime.eval("const e = new Error('boom'); (() => { throw e; })").getFunction()

    for _ in 0..<100 {
      _ = try? thrower.call()
    }
    runtime.collectGarbage()

    let iterations = 10_000
    var leakedBlocks = UInt32.max
    for _ in 0..<3 {
      var before = malloc_statistics_t()
      malloc_zone_statistics(malloc_default_zone(), &before)
      for _ in 0..<iterations {
        _ = try? thrower.call()
      }
      runtime.collectGarbage()
      var after = malloc_statistics_t()
      malloc_zone_statistics(malloc_default_zone(), &after)
      let delta = after.blocks_in_use > before.blocks_in_use ? after.blocks_in_use - before.blocks_in_use : 0
      leakedBlocks = min(leakedBlocks, delta)
    }
    #expect(
      leakedBlocks < iterations / 4,
      "Leaked at least \(leakedBlocks) blocks in each round of \(iterations) caught JS errors"
    )
  }

  // MARK: - Runtime teardown safety

  @Test
  func `error thrown by a JS function call survives runtime deinit`() throws {
    var caught: (any Error)?
    do {
      let localRuntime = JavaScriptRuntime()
      try withExtendedLifetime(localRuntime) {
        let thrower = try localRuntime.eval("(() => { throw new Error('boom from call'); })").getFunction()
        _ = try thrower.call()
      }
    } catch {
      caught = error
    }
    let error = try #require(caught)
    #expect(String(describing: error).contains("boom from call"))
  }

  @Test
  func `JavaScriptError survives runtime deinit`() throws {
    let error: JavaScriptError = {
      let localRuntime = JavaScriptRuntime()
      return JavaScriptError(localRuntime, message: "explicit boom")
    }()
    #expect(String(describing: error).contains("explicit boom"))
  }

  @Test
  func `JavaScriptError from a rejected promise survives runtime teardown`() async throws {
    var caught: JavaScriptError?
    try await TestRuntimeScheduler().makeRuntime().run { localRuntime in
      let promise = try localRuntime.eval("Promise.reject(new Error('rejected boom'))").getPromise()
      do {
        _ = try await promise.await()
      } catch let error as JavaScriptError {
        caught = error
      }
    }
    let error = try #require(caught)
    #expect(String(describing: error).contains("rejected boom"))
  }

  @Test
  func `JavaScriptError from a dead runtime can be rethrown into another runtime`() throws {
    var caught: (any Error)?
    do {
      let deadRuntime = JavaScriptRuntime()
      try withExtendedLifetime(deadRuntime) {
        let thrower = try deadRuntime.eval("(() => { throw new Error('from dead runtime'); })").getFunction()
        _ = try thrower.call()
      }
    } catch {
      caught = error
    }
    let staleError = try #require(caught)
    let fn = runtime.createFunction("rethrowStale") { _, _, _, _ in
      throw staleError
    }
    runtime.global().setProperty("rethrowStale", value: fn)
    let message = try runtime.eval("try { rethrowStale(); '' } catch (e) { e.message }").getString()
    #expect(message.contains("from dead runtime"))
  }

  @Test
  func `JavaScriptError from another live runtime degrades to message when rethrown`() throws {
    let otherRuntime = JavaScriptRuntime()
    let otherError: JavaScriptError = try withExtendedLifetime(otherRuntime) {
      let err = JavaScriptError(otherRuntime, from: CodedError(message: "from live runtime", code: "E_OTHER"))
      let fn = runtime.createFunction("rethrowCrossRuntime") { _, _, _, _ in
        throw err
      }
      runtime.global().setProperty("rethrowCrossRuntime", value: fn)
      let result = try runtime.eval("try { rethrowCrossRuntime(); '' } catch (e) { e.message + '|' + (e.code ?? '') }")
        .getString()
      #expect(result == "from live runtime|")
      return err
    }
    #expect(otherError.message == "from live runtime")
  }

  @Test
  func `JavaScriptError preserves identity across wrappers of the same underlying runtime`() throws {
    let aliasRuntime = runtime.withUnsafePointee { JavaScriptRuntime(unsafePointer: $0) }
    try withExtendedLifetime(aliasRuntime) {
      let aliasError = JavaScriptError(aliasRuntime, from: CodedError(message: "same engine", code: "E_SAME"))
      let fn = runtime.createFunction("rethrowAlias") { _, _, _, _ in
        throw aliasError
      }
      runtime.global().setProperty("rethrowAlias", value: fn)
      let result = try runtime.eval("try { rethrowAlias(); '' } catch (e) { e.message + '|' + (e.code ?? '') }")
        .getString()
      #expect(result == "same engine|E_SAME")
    }
  }

  @Test
  func `dropping JavaScriptError off the JavaScript thread while runtime executes is safe`() async throws {
    let testRuntime = await ReleasableTestRuntime()
    let runtime = try #require(testRuntime.runtime)

    let message: String = try await Task.detached {
      let promise = try await testRuntime.scheduler.runIsolated {
        UncheckedSendable(value: try runtime.eval("Promise.reject(new Error('off-thread drop'))").getPromise())
      }
      do {
        _ = try await promise.value.await()
        Issue.record("Expected promise to reject")
        return ""
      } catch let error as JavaScriptError {
        return error.message
      }
    }.value
    #expect(message.contains("off-thread drop"))

    let deadline = ContinuousClock.now + .seconds(5)
    var remainingLongLived = -1
    while ContinuousClock.now < deadline {
      remainingLongLived = try await testRuntime.scheduler.runIsolated {
        runtime.longLivedObjects.count
      }
      if remainingLongLived == 0 {
        break
      }
      try await Task.sleep(for: .milliseconds(5))
    }
    let sum = try await testRuntime.scheduler.runIsolated {
      try runtime.eval("1 + 2").getInt()
    }
    #expect(sum == 3)
    #expect(remainingLongLived == 0)

    await testRuntime.tearDown()
  }
}

// MARK: - Test error types

private struct SimpleError: JavaScriptThrowable {
  var message: String
}

private struct CodedError: JavaScriptThrowable {
  var message: String
  var code: String
}
