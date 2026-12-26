// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Testing

// `Task.encode` settles its promise from a detached task, so the runtime here needs a real thread
// for that settle to land on. A standalone `JavaScriptRuntime()` would run it inline on the
// cooperative thread, concurrently with whatever the test body is doing to the same runtime. Every
// call that touches the runtime runs through `runIsolated` for the same reason; `await()` itself is
// a plain Swift suspension and resumes on the thread that settled the promise.
@Suite("JavaScriptCodable+Task")
struct JavaScriptCodableTaskTests {
  @Test
  func `encodes a task as a promise object`() async throws {
    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await runtime.scheduler.runIsolated {
      let task = Task<Int, any Error> {
        return 42
      }
      let encoded = try Task.encode(task, in: runtime.runtime)
      #expect(encoded.isObject() == true)
      return UncheckedSendable(value: try encoded.getPromise())
    }
    _ = try await promise.value.await()
  }

  @Test
  func `resolves with the encoded success value`() async throws {
    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await runtime.scheduler.runIsolated {
      let task = Task<Int, any Error> {
        return 42
      }
      return UncheckedSendable(value: try Task.encode(task, in: runtime.runtime).getPromise())
    }
    let result = try await promise.value.await()
    #expect(result.getInt() == 42)
  }

  @Test
  func `resolves with a value produced after suspension`() async throws {
    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await runtime.scheduler.runIsolated {
      let task = Task<String, any Error> {
        try await Task.sleep(nanoseconds: 10_000_000) // 10ms
        return "done"
      }
      return UncheckedSendable(value: try Task.encode(task, in: runtime.runtime).getPromise())
    }
    let result = try await promise.value.await()
    #expect(result.getString() == "done")
  }

  @Test
  func `rejects when the task throws`() async throws {
    struct TestError: Error {}
    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await runtime.scheduler.runIsolated {
      let task = Task<Int, any Error> {
        throw TestError()
      }
      return UncheckedSendable(value: try Task.encode(task, in: runtime.runtime).getPromise())
    }
    await #expect(throws: Error.self) {
      _ = try await promise.value.await()
    }
  }

  @Test
  func `encodes a non-throwing task`() async throws {
    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await runtime.scheduler.runIsolated {
      let task = Task<Int, Never> {
        return 7
      }
      return UncheckedSendable(value: try Task.encode(task, in: runtime.runtime).getPromise())
    }
    let result = try await promise.value.await()
    #expect(result.getInt() == 7)
  }

  @Test
  func `encodes a task whose success is itself codable`() async throws {
    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await runtime.scheduler.runIsolated {
      let task = Task<[String: Int], any Error> {
        return ["answer": 42]
      }
      return UncheckedSendable(value: try Task.encode(task, in: runtime.runtime).getPromise())
    }
    // Reading the object touches the runtime, so it happens on the runtime's thread.
    let result = try await promise.value.await().ref()
    let answer = try await runtime.scheduler.runIsolated {
      try result.take().getObject().getProperty("answer").getInt()
    }
    #expect(answer == 42)
  }

  @Test
  func `encodes a task nested inside a container`() async throws {
    // The motivating case: a promise handed to JS as a *value* rather than a function's own return.
    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promises = try await runtime.scheduler.runIsolated {
      let tasks = [
        Task<Int, any Error> { return 1 },
        Task<Int, any Error> { return 2 },
      ]
      let array = try [Task<Int, any Error>].encode(tasks, in: runtime.runtime).getArray()
      #expect(array.length == 2)
      return [
        UncheckedSendable(value: try array.getValue(at: 0).getPromise()),
        UncheckedSendable(value: try array.getValue(at: 1).getPromise()),
      ]
    }
    let first = try await promises[0].value.await()
    let second = try await promises[1].value.await()
    #expect(first.getInt() == 1)
    #expect(second.getInt() == 2)
  }

  @Test
  func `rejects and deregisters settler when encoding the task result throws`() async throws {
    struct FailingResult: JavaScriptEncodable {
      struct EncodeError: Error {}
      static func encode(_ value: FailingResult, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
        throw EncodeError()
      }
    }

    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await runtime.scheduler.runIsolated {
      let task = Task<FailingResult, any Error> {
        return FailingResult()
      }
      return UncheckedSendable(value: try Task.encode(task, in: runtime.runtime).getPromise())
    }
    await #expect(throws: Error.self) {
      _ = try await promise.value.await()
    }
    // Only `promise` and its stored rejection `JavaScriptError` stay registered; `PromiseSettler`
    // deregistered on settlement.
    let registeredCount = try await runtime.scheduler.runIsolated {
      runtime.runtime.longLivedObjects.count
    }
    #expect(registeredCount == 2)
  }

  @Test
  func `rejects with JavaScriptThrowable message and code`() async throws {
    struct TaskCodedError: JavaScriptThrowable {
      var message: String { "task boom" }
      var code: String { "ERR_TASK" }
    }

    let runtime = await TestRuntimeScheduler().makeRuntime()
    let promise = try await runtime.scheduler.runIsolated {
      let task = Task<Int, any Error> {
        throw TaskCodedError()
      }
      let promiseValue = try Task.encode(task, in: runtime.runtime)
      runtime.runtime.global().setProperty("taskPromise", value: promiseValue)
      return UncheckedSendable(
        value: try runtime.runtime.eval(
          "globalThis.taskPromise.then(() => null, (e) => [e instanceof Error, e.message, e.code])"
        ).getPromise()
      )
    }
    let settled = try await promise.value.await().ref()
    try await runtime.scheduler.runIsolated {
      let array = try settled.take().getArray()
      #expect(array[0].getBool() == true)
      #expect(array[1].getString() == "task boom")
      #expect(array[2].getString() == "ERR_TASK")
      // Only `promise` (a wrapped promise) stays registered; the task's `PromiseSettler` deregistered.
      #expect(runtime.runtime.longLivedObjects.count == 1)
    }
  }

  @Test
  func `propagates promise construction failure without registering a settler`() async throws {
    let runtime = await TestRuntimeScheduler().makeRuntime()
    try await runtime.scheduler.runIsolated {
      try runtime.runtime.eval("globalThis.Promise = undefined")
      let task = Task<Int, any Error> {
        return 1
      }
      #expect(throws: Error.self) {
        _ = try Task.encode(task, in: runtime.runtime)
      }
    }
    // Dropping the thrown `JavaScriptError` on the JS thread batches its deregistration through
    // `scheduleRelease`, so wait for the batch to drain before asserting the collection is empty.
    let deadline = ContinuousClock.now + .seconds(5)
    var registeredCount = -1
    while ContinuousClock.now < deadline {
      registeredCount = try await runtime.scheduler.runIsolated {
        runtime.runtime.longLivedObjects.count
      }
      if registeredCount == 0 {
        break
      }
      try await Task.sleep(for: .milliseconds(5))
    }
    #expect(registeredCount == 0)
  }

  @Test(.timeLimit(.minutes(1)))
  func `task completing after runtime teardown does not crash`() async throws {
    final class ReleasedOnDeinit: JavaScriptEncodable, Sendable {
      private let onDeinit: @Sendable () -> Void

      init(onDeinit: @escaping @Sendable () -> Void) {
        self.onDeinit = onDeinit
      }

      deinit {
        onDeinit()
      }

      static func encode(_ value: ReleasedOnDeinit, in runtime: borrowing JavaScriptRuntime) throws -> JavaScriptValue {
        Issue.record("encode should not run after runtime teardown")
        return .undefined()
      }
    }

    let gate = AsyncStream<Void>.makeStream()
    let (releasedStream, releasedContinuation) = AsyncStream<Void>.makeStream()

    do {
      let task = Task<ReleasedOnDeinit, any Error> {
        for await _ in gate.stream {
          break
        }
        return ReleasedOnDeinit {
          releasedContinuation.yield()
          releasedContinuation.finish()
        }
      }

      do {
        let runtime = JavaScriptRuntime()
        try await encodeAndExpectOneLongLivedObject(task: task, in: runtime)
        // Leaving the scope destroys the runtime while `task` is still pending.
      }

      gate.continuation.yield()
      gate.continuation.finish()
      // Wait for `task` to finish before dropping our handle; `ReleasedOnDeinit.deinit` then runs
      // only after `Task.encode`'s detached task has also called `settler.resolve` and exited.
      _ = try await task.value
    }

    for await _ in releasedStream {
      break
    }
  }

  @JavaScriptActor
  private func encodeAndExpectOneLongLivedObject<T: JavaScriptEncodable & Sendable>(
    task: Task<T, any Error>,
    in runtime: JavaScriptRuntime
  ) throws {
    _ = try Task.encode(task, in: runtime)
    #expect(runtime.longLivedObjects.count == 1)
  }
}
