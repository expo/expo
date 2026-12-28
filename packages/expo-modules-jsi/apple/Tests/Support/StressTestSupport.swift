// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Foundation

/// Hands an error to another thread, which takes it out, so only the receiver keeps it. An error that
/// holds a JSI value must not outlive its runtime on a thread that the test doesn't control.
final class ErrorHandOff: @unchecked Sendable {
  private let lock = NSLock()
  private var error: (any Error)?

  init(_ error: any Error) {
    self.error = error
  }

  func take() -> (any Error)? {
    return lock.withLock {
      defer { error = nil }
      return error
    }
  }
}

/// A Swift error that holds no JSI value.
struct StressError: Error {
  let index: Int
}

/// A seeded random number generator (SplitMix64), so a failing random order can be run again with
/// its seed.
struct SeededGenerator: RandomNumberGenerator {
  private var state: UInt64

  init(seed: UInt64) {
    self.state = seed
  }

  mutating func next() -> UInt64 {
    state &+= 0x9E37_79B9_7F4A_7C15
    var value = state
    value = (value ^ (value >> 30)) &* 0xBF58_476D_1CE4_E5B9
    value = (value ^ (value >> 27)) &* 0x94D0_49BB_1331_11EB
    return value ^ (value >> 31)
  }
}

/// Counts finished work across threads.
final class CompletionCounter: @unchecked Sendable {
  private let lock = NSLock()
  private var finished = 0

  var count: Int {
    lock.withLock { finished }
  }

  func finish() {
    lock.withLock { finished += 1 }
  }
}

/// Holds the tasks that a runtime dispatches, like ``HeldTaskScheduler``, and handles them one at a time
/// in an order that the caller picks: it runs a task, drops it without running it, or copies it and
/// releases the copy later. This checks the runtime against the orders that a host can produce.
final class ShufflingTaskScheduler: @unchecked Sendable {
  enum Action {
    case run
    case drop
    case runAndKeepCopy
  }

  private let lock = NSLock()
  private var tasks: [HostTask] = []
  private var copies: [HostTask] = []

  /// What the runtime gets as its opaque scheduler pointer. A retained reference that is never released,
  /// like ``TestRuntimeScheduler/opaquePointer``.
  private(set) lazy var opaquePointer: UnsafeMutableRawPointer = Unmanaged.passRetained(self).toOpaque()

  var count: Int {
    lock.withLock { tasks.count }
  }

  fileprivate func append(_ task: HostTask) {
    lock.withLock { tasks.append(task) }
  }

  /// Handles the held task at `index` modulo the number of held tasks. Call on the JavaScript thread.
  /// Returns `false` when no task is held.
  func handleTask(at index: Int, with action: Action) -> Bool {
    let task: HostTask? = lock.withLock {
      guard !tasks.isEmpty else {
        return nil
      }
      return tasks.remove(at: index % tasks.count)
    }
    guard let task else {
      return false
    }
    switch action {
    case .run:
      task.run()
    case .drop:
      break
    case .runAndKeepCopy:
      let copy = task.copy()
      task.run()
      lock.withLock { copies.append(copy) }
    }
    return true
  }

  /// Drops the held tasks and the kept copies without running them.
  func dropAll() {
    let dropped = lock.withLock {
      defer {
        tasks.removeAll()
        copies.removeAll()
      }
      return tasks + copies
    }
    _ = consume dropped
  }
}

/// A host dispatch function that keeps every task in the ``ShufflingTaskScheduler`` passed as
/// `schedulerPointer` without running it.
let holdShuffledOnTestRuntime: HostDispatchTask = { schedulerPointer, _, task, performAction in
  let hostTask = HostTask(task, performAction)
  guard let schedulerPointer else {
    return
  }
  Unmanaged<ShufflingTaskScheduler>.fromOpaque(schedulerPointer).takeUnretainedValue().append(hostTask)
}

/// Calls `body` until it returns a value or `timeout` passes. Returns `nil` on timeout.
func poll<T: Sendable>(
  timeout: Duration = .seconds(10),
  _ body: () async throws -> T?
) async throws -> T? {
  let deadline = ContinuousClock.now + timeout
  while true {
    if let value = try await body() {
      return value
    }
    if ContinuousClock.now >= deadline {
      return nil
    }
    try await Task.sleep(for: .milliseconds(5))
  }
}
