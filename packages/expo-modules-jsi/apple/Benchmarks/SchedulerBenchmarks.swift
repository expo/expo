// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Testing

/// A host scheduler that queues tasks and runs them when the benchmark drains the queue, on the thread
/// that queued them, as React Native's scheduler runs its queue on the JavaScript thread. A queued task
/// is a task pointer and its function, stored without an allocation. The host does the least work it
/// can, so the benchmark measures the runtime's side of scheduling: creating the task, handing it to
/// the host, and running and releasing it. React Native's scheduler adds its own queue and lock, and
/// it moves its `std::function`, which copies the task once more for each move.
private final class QueuedHostScheduler: @unchecked Sendable {
  struct QueuedTask {
    let task: UnsafeMutableRawPointer
    let performAction: @convention(c) (UnsafeMutableRawPointer, Int32) -> Void
  }

  var tasks: [QueuedTask] = []
  private var draining: [QueuedTask] = []

  /// Runs and releases the queued tasks, also the ones that running or releasing a task queues.
  func drain() {
    while !tasks.isEmpty {
      swap(&tasks, &draining)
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

private let queueHostTask: HostDispatchTask = { schedulerPointer, _, task, performAction in
  guard let schedulerPointer else {
    performAction(task, 2)
    return
  }
  Unmanaged<QueuedHostScheduler>.fromOpaque(schedulerPointer).takeUnretainedValue().tasks.append(
    QueuedHostScheduler.QueuedTask(task: task, performAction: performAction)
  )
}

/// Like `benchmarkCase`, but the runtime schedules its work on a ``QueuedHostScheduler``.
private func queuedHostBenchmarkCase(
  _ body: @escaping @JavaScriptActor (JavaScriptRuntime, QueuedHostScheduler) throws -> Void
) async throws {
  try await Task(priority: .high) { @JavaScriptActor in
    let host = QueuedHostScheduler()
    let owningRuntime = JavaScriptRuntime()
    let runtime = owningRuntime.withUnsafePointee { runtimePointer in
      JavaScriptRuntime(
        unsafePointer: runtimePointer,
        scheduler: Unmanaged.passUnretained(host).toOpaque(),
        dispatchTask: unsafeBitCast(queueHostTask, to: UnsafeRawPointer.self)
      )
    }
    defer {
      host.drain()
      withExtendedLifetime((owningRuntime, host)) {}
    }
    try body(runtime, host)
  }.value
}

private final class Counter: @unchecked Sendable {
  var value = 0
}

/// Benchmarks for scheduling work on the JavaScript thread through a host scheduler.
extension JSIBenchmarks {
  /// Each operation hands a task to the host scheduler, which queues it, and runs and releases it when
  /// the benchmark drains the queue. It is the path of every scheduled event and every scheduled call.
  @Test
  func `schedule and run a task with a queueing host scheduler`() async throws {
    try await queuedHostBenchmarkCase { runtime, host in
      let counter = Counter()
      try benchmark("host scheduler: schedule and run a task", runtime: runtime) { iterations in
        for _ in 0..<iterations {
          runtime.schedule {
            counter.value += 1
          }
        }
        host.drain()
      }
    }
  }
}
