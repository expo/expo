// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Foundation
import Testing

/// Settles, awaits and tears down promises from many threads at once. Run these tests with Thread
/// Sanitizer too: most of the races they look for don't crash on their own.
///
/// A test thread that is not the JavaScript thread passes only values without JSI handles, or hands its
/// JSI value to the promise in the settle call. A thread that still held a JSI value after the runtime
/// is gone would destroy it against freed memory, and no runtime code can prevent that.
@Suite(.serialized)
struct JavaScriptPromiseStressTests {
  @Test(.timeLimit(.minutes(1)))
  func `threads that race to settle each promise settle it once and leak no payload`() async throws {
    let testRuntime = await TestRuntimeScheduler().makeRuntime()
    let count = 200
    let fixture = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      _ = try runtime.eval(
        """
        globalThis.outcomes = [];
        globalThis.pending = [];
        globalThis.track = (promise, index) => {
          pending.push(promise.then(
            (value) => { outcomes[index] = typeof value; },
            () => { outcomes[index] = 'error'; }
          ));
        };
        """
      )
      let fixture = RacingSettlesFixture(baseline: runtime.longLivedObjects.count)
      for index in 0..<count {
        let promise = try JavaScriptPromise(runtime)
        runtime.global().setProperty("testPromise", value: promise.asValue())
        _ = try runtime.eval("track(testPromise, \(index))")
        fixture.promises.append(promise.ref())

        let object = runtime.createObject()
        fixture.weakPayloads.append(object.createWeak().ref())
        fixture.objects.append(object.takeValue().ref())

        let errorObject = try runtime.eval("new Error('stress')").getObject()
        fixture.weakPayloads.append(errorObject.createWeak().ref())
        fixture.errors.append(ErrorHandOff(JavaScriptError(runtime, value: errorObject.takeValue())))
      }
      return fixture
    }

    // Three settles of each promise run on different threads at about the same time, in an order that
    // differs between promises.
    await withCheckedContinuation { (finished: CheckedContinuation<Void, Never>) in
      DispatchQueue.global().async {
        DispatchQueue.concurrentPerform(iterations: count * 3) { iteration in
          let index = iteration / 3
          fixture.promises[index].withUnwrappedValue { promise in
            switch (iteration + index) % 3 {
            case 0:
              promise.resolve(Double(index))
            case 1:
              if let value = fixture.objects[index].take() {
                promise.resolve(value)
              }
            default:
              if let error = fixture.errors[index].take() {
                promise.reject(error)
              }
            }
          }
        }
        finished.resume()
      }
    }

    let outcomes = try await poll {
      try await testRuntime.scheduler.runIsolated { () -> String? in
        let runtime = testRuntime.runtime
        let settled = try runtime.eval("outcomes.filter((outcome) => outcome !== undefined).length").getInt()
        return settled == count ? try runtime.eval("outcomes.join(',')").getString() : nil
      }
    }
    let outcomeList = try #require(outcomes).split(separator: ",")
    #expect(outcomeList.count == count)
    #expect(outcomeList.allSatisfy { ["number", "object", "error"].contains($0) })

    // The settles that lost the race release their payloads, and the promises release theirs when they
    // are dropped. Then nothing keeps a payload alive.
    try await testRuntime.scheduler.runIsolated {
      _ = try testRuntime.runtime.eval(
        "globalThis.pending = null; globalThis.outcomes = null; globalThis.testPromise = null"
      )
      for promise in fixture.promises {
        promise.release()
      }
    }
    let isReleased = try await poll {
      try await testRuntime.scheduler.runIsolated {
        testRuntime.runtime.longLivedObjects.count == fixture.baseline ? true : nil
      }
    }
    #expect(isReleased == true)
    let alivePayloads = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      let alive = {
        fixture.weakPayloads.count { weak in weak.withUnwrappedValue { $0.lock() != nil } ?? false }
      }
      runtime.collectGarbage(until: { alive() == 0 })
      let result = alive()
      for weak in fixture.weakPayloads {
        weak.release()
      }
      return result
    }
    #expect(alivePayloads == 0)
  }

  @Test(.timeLimit(.minutes(1)))
  func `async functions that finish off the JavaScript thread all settle and leak nothing`() async throws {
    let testRuntime = await TestRuntimeScheduler().makeRuntime()
    let calls = 1_000
    let baseline = try await testRuntime.scheduler.runIsolated {
      let runtime = testRuntime.runtime
      let baseline = runtime.longLivedObjects.count
      let work = runtime.createAsyncFunction("work") { _, arguments, _ in
        let index = arguments[0].getInt()
        return { runtime in
          // The body resumes on another thread, as a body that awaits native work does.
          try await Task.sleep(for: .microseconds((index % 5) * 50))
          switch index % 4 {
          case 0:
            // A number needs no runtime, so it can be created on this thread.
            return .number(Double(index))
          case 1:
            throw StressError(index: index)
          case 2:
            return try await runtime.execute { () -> JavaScriptValue in
              let object = runtime.createObject()
              object.setProperty("index", value: index)
              return object.takeValue()
            }
          default:
            throw try await runtime.execute {
              JavaScriptError(runtime, message: "stress \(index)")
            }
          }
        }
      }
      runtime.global().setProperty("work", value: work)
      _ = try runtime.eval(
        """
        globalThis.summary = undefined;
        Promise.allSettled(Array.from({ length: \(calls) }, (_, index) => work(index))).then((results) => {
          globalThis.summary = results
            .map((result) => (result.status === 'fulfilled' ? typeof result.value : 'rejected'))
            .join(',');
        });
        """
      )
      return baseline
    }

    let summary = try await poll {
      try await testRuntime.scheduler.runIsolated { () -> String? in
        let summary = try testRuntime.runtime.eval("globalThis.summary")
        return summary.isUndefined() ? nil : summary.getString()
      }
    }
    let results = try #require(summary).split(separator: ",")
    #expect(results.count == calls)
    for (index, result) in results.enumerated() {
      let expected = ["number", "rejected", "object", "rejected"][index % 4]
      #expect(result == expected, "call \(index)")
    }

    let isReleased = try await poll {
      try await testRuntime.scheduler.runIsolated {
        testRuntime.runtime.longLivedObjects.count == baseline ? true : nil
      }
    }
    #expect(isReleased == true)
  }

  @Test(.timeLimit(.minutes(1)))
  func `tearing down the runtime while threads settle and await promises does not crash`() async throws {
    for _ in 0..<30 {
      let testRuntime = await ReleasableTestRuntime()
      let count = 40
      let promises = try await testRuntime.scheduler.runIsolated {
        let runtime = try #require(testRuntime.runtime)
        return try (0..<count).map { index in
          let promise = try JavaScriptPromise(runtime)
          if index % 2 == 0 {
            // Queued with a JS object. The teardown sweep releases the object when the runtime goes away
            // before the task runs.
            promise.resolve(runtime.createObject().takeValue())
          }
          return UncheckedSendable(value: promise)
        }
      }

      let finished = CompletionCounter()
      let settlers = Task.detached {
        DispatchQueue.concurrentPerform(iterations: count) { index in
          if index % 3 == 0 {
            promises[index].value.reject(StressError(index: index))
          } else {
            promises[index].value.resolve(Double(index))
          }
        }
        finished.finish()
      }
      // Several tasks await each promise that can only settle with a number, so the first `await()` moves
      // the value out while the teardown sweep can run.
      let awaitedIndices = (0..<count).filter { $0 % 2 == 1 && $0 % 3 != 0 }
      let awaiters = (0..<4).map { _ in
        Task.detached {
          for index in awaitedIndices {
            _ = try? await promises[index].value.await()
          }
          finished.finish()
        }
      }

      try await Task.sleep(for: .microseconds(Int.random(in: 0..<2_000)))
      await testRuntime.tearDown()

      await settlers.value
      for awaiter in awaiters {
        await awaiter.value
      }
      #expect(finished.count == 5)
    }
  }

  @Test(.timeLimit(.minutes(1)))
  func `hostile thenables don't crash the checks, the wrapping or the awaiting`() async throws {
    // Each thenable either can't be wrapped, or settles when it is awaited.
    let thenables = [
      "({ get then() { throw new Error('then getter') } })",
      "({ then: 1 })",
      "({ get then() { return {}; } })",
      "({ then() { throw new Error('then call'); } })",
      "({ then(resolve) { resolve(1); resolve(2); } })",
      "({ then(resolve, reject) { reject(new Error('first')); resolve(1); } })",
      "({ then(resolve) { resolve(); } })",
      "({ get then() { globalThis.reads = (globalThis.reads ?? 0) + 1; return (resolve) => resolve(reads); } })",
      "Object.assign(Promise.resolve(1), { then: undefined })",
    ]
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      for source in thenables {
        let promise = try await runtime.execute { () -> UncheckedSendable<JavaScriptPromise>? in
          let value = try runtime.eval(source)
          _ = value.isThenable()
          return try? UncheckedSendable(value: JavaScriptPromise(runtime, value.getObject()))
        }
        if let promise {
          _ = try? await promise.value.await()
        }
      }
      let sum = try await runtime.execute { try runtime.eval("1 + 1").getInt() }
      #expect(sum == 2)
    }
  }

  @Test(.timeLimit(.minutes(1)))
  func `Promise polyfills either fail the creation or give a promise that settles`() async throws {
    let polyfills = [
      // Never calls the executor.
      "function (executor) { this.executor = executor; }",
      // Calls the executor after it returns.
      "function (executor) { const promise = new NativePromise(() => {}); NativePromise.resolve().then(() => executor(() => {}, () => {})); return promise; }",
      // Calls the executor twice.
      "function (executor) { const promise = new NativePromise(executor); executor(() => {}, () => {}); return promise; }",
      // Throws.
      "function () { throw new Error('polyfill'); }",
    ]
    try await TestRuntimeScheduler().makeRuntime().run { runtime in
      for polyfill in polyfills {
        let promise = try await runtime.execute { () -> UncheckedSendable<JavaScriptPromise>? in
          _ = try runtime.eval("globalThis.NativePromise ??= Promise; globalThis.Promise = \(polyfill);")
          defer {
            _ = try? runtime.eval("globalThis.Promise = NativePromise;")
          }
          guard let promise = try? JavaScriptPromise(runtime) else {
            return nil
          }
          promise.resolve(1)
          return UncheckedSendable(value: promise)
        }
        if let promise {
          #expect(try await promise.value.await().getInt() == 1, "Polyfill: \(polyfill)")
        }
      }
      let sum = try await runtime.execute { try runtime.eval("1 + 1").getInt() }
      #expect(sum == 2)
    }
  }

  @Test(.timeLimit(.minutes(1)))
  func `promises survive a host that runs, drops and copies tasks in random order`() async throws {
    // To run the orders of a failed run again, pass its seed to the test runner, for example with
    // `TEST_RUNNER_EXPO_JSI_STRESS_SEED=<seed>` in the environment of `xcodebuild`.
    let environment = ProcessInfo.processInfo.environment
    let baseSeed = environment["EXPO_JSI_STRESS_SEED"].flatMap(UInt64.init) ?? UInt64.random(in: .min ... .max)
    for offset in 0..<40 {
      let seed = baseSeed &+ UInt64(offset)
      let isFinished = try await runPromisesOnShufflingHost(seed: seed)
      #expect(isFinished, "Seed \(seed) (EXPO_JSI_STRESS_SEED=\(baseSeed))")
    }
  }
}

/// The promises and payloads of ``JavaScriptPromiseStressTests``, created on the JavaScript thread and
/// settled from other threads.
private final class RacingSettlesFixture: @unchecked Sendable {
  let baseline: Int
  var promises: [JavaScriptRef<JavaScriptPromise>] = []
  var objects: [JavaScriptValue.Ref] = []
  var errors: [ErrorHandOff] = []
  var weakPayloads: [JavaScriptRef<JavaScriptWeakObject>] = []

  init(baseline: Int) {
    self.baseline = baseline
  }
}

/// Settles and awaits promises while a ``ShufflingTaskScheduler`` handles the runtime's tasks in the order
/// that `seed` gives, and tears the runtime down at a step that `seed` picks. Returns whether every settle
/// and every `await()` finished.
private func runPromisesOnShufflingHost(seed: UInt64) async throws -> Bool {
  var generator = SeededGenerator(seed: seed)
  let host = ShufflingTaskScheduler()
  let testRuntime = await ReleasableTestRuntime(
    schedulerPointer: host.opaquePointer,
    dispatch: holdShuffledOnTestRuntime
  )
  let count = 16
  let promises = try await testRuntime.scheduler.runIsolated {
    let runtime = try #require(testRuntime.runtime)
    return try (0..<count).map { index in
      let promise = try JavaScriptPromise(runtime)
      switch index % 4 {
      case 0:
        promise.resolve(runtime.createObject().takeValue())
      case 1:
        promise.reject(JavaScriptError(runtime, message: "stress \(index)"))
      default:
        break
      }
      return UncheckedSendable(value: promise)
    }
  }

  let finished = CompletionCounter()
  Task.detached {
    DispatchQueue.concurrentPerform(iterations: count) { index in
      switch index % 4 {
      case 2:
        promises[index].value.resolve(Double(index))
      case 3:
        promises[index].value.reject(StressError(index: index))
      default:
        // A settle is already queued, so this one is ignored.
        promises[index].value.resolve(-1.0)
      }
    }
    finished.finish()
  }
  let awaitedIndices = Array(stride(from: 2, to: count, by: 4))
  for _ in 0..<3 {
    Task.detached {
      for index in awaitedIndices {
        _ = try? await promises[index].value.await()
      }
      finished.finish()
    }
  }

  let teardownStep = Int.random(in: 0..<80, using: &generator)
  var isTornDown = false
  let deadline = ContinuousClock.now + .seconds(10)
  for step in 0... {
    if step == teardownStep {
      await testRuntime.tearDown()
      isTornDown = true
    }
    let index = Int.random(in: 0..<1_000, using: &generator)
    let action: ShufflingTaskScheduler.Action =
      switch Int.random(in: 0..<10, using: &generator) {
      case 0..<6: .run
      case 6..<8: .drop
      default: .runAndKeepCopy
      }
    let spawnsPromise = Int.random(in: 0..<10, using: &generator) == 0
    let handled = await testRuntime.scheduler.run {
      if spawnsPromise {
        // A promise that is dropped right after it queued a settle: its release goes through the host too.
        JavaScriptActor.assumeIsolated {
          if let runtime = testRuntime.runtime, let promise = try? JavaScriptPromise(runtime) {
            promise.resolve(runtime.createObject().takeValue())
          }
        }
      }
      return host.handleTask(at: index, with: action)
    }
    if isTornDown && !handled && finished.count == 4 {
      break
    }
    if ContinuousClock.now >= deadline {
      break
    }
    if !handled {
      // The settles and awaits of other threads may still be on their way to the host.
      try await Task.sleep(for: .microseconds(100))
    }
  }
  if !isTornDown {
    await testRuntime.tearDown()
  }
  host.dropAll()
  return finished.count == 4
}
