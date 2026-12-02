// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Foundation
import Testing

/// A host scheduler that queues tasks and runs them when the benchmark drains the queue, like the host of
/// `SchedulerBenchmarks.swift`, with a lock, so that other threads can queue tasks too. The settles go
/// through it, as they go through React Native's scheduler in an app, so these benchmarks measure the
/// queued settle paths that a runtime without a host scheduler skips.
private final class LockedQueueHost: @unchecked Sendable {
  struct QueuedTask {
    let task: UnsafeMutableRawPointer
    let performAction: @convention(c) (UnsafeMutableRawPointer, Int32) -> Void
  }

  private let lock = NSLock()
  private var tasks: [QueuedTask] = []
  private var draining: [QueuedTask] = []

  fileprivate func append(_ task: QueuedTask) {
    lock.withLock { tasks.append(task) }
  }

  /// Runs and releases the queued tasks, also the ones that running or releasing a task queues.
  func drain() {
    while true {
      lock.withLock { swap(&tasks, &draining) }
      if draining.isEmpty {
        return
      }
      for queued in draining {
        queued.performAction(queued.task, 0)
        queued.performAction(queued.task, 2)
      }
      draining.removeAll(keepingCapacity: true)
    }
  }

  deinit {
    for queued in tasks {
      queued.performAction(queued.task, 2)
    }
  }
}

private let queueLockedHostTask: HostDispatchTask = { schedulerPointer, _, task, performAction in
  guard let schedulerPointer else {
    performAction(task, 2)
    return
  }
  Unmanaged<LockedQueueHost>.fromOpaque(schedulerPointer).takeUnretainedValue().append(
    LockedQueueHost.QueuedTask(task: task, performAction: performAction)
  )
}

/// Like `benchmarkCase`, but the runtime schedules its work on a ``LockedQueueHost``.
private func lockedHostBenchmarkCase(
  _ body: @escaping @JavaScriptActor (JavaScriptRuntime, LockedQueueHost) throws -> Void
) async throws {
  try await Task(priority: .high) { @JavaScriptActor in
    let host = LockedQueueHost()
    // Retained and never released, like the host of a test runtime: the release queue can dispatch a batch
    // to the host after the benchmark ends.
    let hostPointer = Unmanaged.passRetained(host).toOpaque()
    let owningRuntime = JavaScriptRuntime()
    let runtime = owningRuntime.withUnsafePointee { runtimePointer in
      JavaScriptRuntime(
        unsafePointer: runtimePointer,
        scheduler: hostPointer,
        dispatchTask: unsafeBitCast(queueLockedHostTask, to: UnsafeRawPointer.self)
      )
    }
    defer {
      host.drain()
      withExtendedLifetime((owningRuntime, host)) {}
    }
    try body(runtime, host)
  }.value
}

private struct HostPromiseBenchmarkError: Error {}

/// Benchmarks for settling promises through a host scheduler, as in an app. The release of a dropped promise
/// goes through the release queue, so a round runs only some of the releases. `ReleaseBenchmarks` measures
/// the release on its own.
extension JSIBenchmarks {
  @Test
  func `host scheduler: create and resolve deferred promise`() async throws {
    try await lockedHostBenchmarkCase { runtime, host in
      try benchmark("host scheduler: create and resolve with a number", runtime: runtime) { iterations in
        for _ in 0..<iterations {
          let promise = try JavaScriptPromise(runtime)
          promise.resolve(42.0)
        }
        host.drain()
      }
    }
  }

  @Test
  func `host scheduler: create and resolve deferred promise with a JavaScriptValue`() async throws {
    try await lockedHostBenchmarkCase { runtime, host in
      let object = runtime.createObject()
      try benchmark("host scheduler: create and resolve with a JavaScriptValue", runtime: runtime) { iterations in
        for _ in 0..<iterations {
          let promise = try JavaScriptPromise(runtime)
          promise.resolve(object.asValue())
        }
        host.drain()
      }
    }
  }

  @Test
  func `host scheduler: create and reject deferred promise`() async throws {
    try await lockedHostBenchmarkCase { runtime, host in
      let error = HostPromiseBenchmarkError()
      try benchmark("host scheduler: create and reject with a Swift error", runtime: runtime) { iterations in
        for _ in 0..<iterations {
          let promise = try JavaScriptPromise(runtime)
          promise.reject(error)
        }
        host.drain()
      }
    }
  }

  @Test
  func `host scheduler: async host function`() async throws {
    try await lockedHostBenchmarkCase { runtime, host in
      let fn = runtime.createAsyncFunction("asyncFn") { _, _, _ in
        return { _ in .number(42) }
      }
      runtime.global().setProperty("benchFn", value: fn)
      let driver = try runtime.eval("(function(n) { for (var i = 0; i < n; i++) benchFn(); })").getFunction()
      try benchmark("host scheduler: async host function", runtime: runtime) { iterations in
        _ = try driver.call(arguments: iterations)
        host.drain()
      }
    }
  }

  /// Four other threads resolve the promises at the same time, so they contend for the lock that the
  /// promises of a runtime share.
  @Test
  func `host scheduler: resolve deferred promises from 4 threads`() async throws {
    try await lockedHostBenchmarkCase { runtime, host in
      try benchmark("host scheduler: resolve from 4 threads", runtime: runtime) { iterations in
        let promises = try (0..<iterations).map { _ in JavaScriptPromise.Ref(try JavaScriptPromise(runtime)) }
        DispatchQueue.concurrentPerform(iterations: 4) { thread in
          for index in stride(from: thread, to: iterations, by: 4) {
            promises[index].withUnwrappedValue { $0.resolve(Double(index)) }
          }
        }
        host.drain()
        for promise in promises {
          promise.release()
        }
        host.drain()
      }
    }
  }
}
