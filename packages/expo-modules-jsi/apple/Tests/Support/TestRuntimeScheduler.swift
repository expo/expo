// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesJSI
import Foundation

/// A scheduler with a thread of its own, for tests whose runtime work has to be serialized with work
/// arriving from other threads, such as a promise settled from a detached task. A standalone
/// `JavaScriptRuntime()` has no JavaScript thread and runs scheduled work inline on whatever thread
/// calls `schedule`, so such a settle would run JavaScript concurrently with the test body. A runtime
/// made with ``makeRuntime()`` dispatches scheduled work to this scheduler's thread instead.
final class TestRuntimeScheduler: @unchecked Sendable {
  // A serial dispatch queue may use different worker threads between callbacks, but
  // JavaScriptRuntime tracks affinity to the specific thread on which it was created.
  private let state: State
  private let thread: Thread

  /// What the runtime gets as its opaque scheduler pointer. A retained `State` that is never released,
  /// like the handle React Native's host passes: the runtime may dispatch to it after this scheduler is
  /// gone, for example when a callback is released on another thread at the end of a test. `State`
  /// drops work that arrives after `stop()`.
  let opaquePointer: UnsafeMutableRawPointer

  init() {
    let state = State()
    self.state = state
    self.opaquePointer = Unmanaged.passRetained(state).toOpaque()
    self.thread = Thread {
      state.run()
    }
    thread.name = "expo.modules.jsi.tests.runtime"
    thread.start()
    state.waitUntilReady()
  }

  deinit {
    state.stop()
  }

  func schedule(_ operation: @escaping () -> Void) {
    state.schedule(operation)
  }

  /// Runs `operation` on the scheduler's thread and blocks until it ran. Runs it right away when called on
  /// that thread.
  func runAndWait(_ operation: @escaping () -> Void) {
    if Thread.current === thread {
      operation()
      return
    }
    let done = DispatchSemaphore(value: 0)
    schedule {
      operation()
      done.signal()
    }
    done.wait()
  }

  /// Blocks the calling thread until at least `count` operations wait in the queue.
  func waitUntilQueued(_ count: Int) {
    state.waitUntilQueued(count)
  }

  func run<R: Sendable>(_ operation: @escaping @Sendable () -> R) async -> R {
    return await withCheckedContinuation { continuation in
      schedule {
        continuation.resume(returning: operation())
      }
    }
  }

  /// Runs a throwing, actor-isolated operation on the scheduler's thread. Test bodies run on
  /// whatever thread the cooperative pool picks, so any work that touches the runtime goes through
  /// this to stay on the runtime's thread.
  func runIsolated<R: Sendable>(_ operation: @escaping @Sendable @JavaScriptActor () throws -> R) async throws -> R {
    return try await withCheckedThrowingContinuation { continuation in
      schedule {
        continuation.resume(with: Result { try JavaScriptActor.assumeIsolated(operation) })
      }
    }
  }

  /// Makes the scheduler drain the runtime's microtask queue after each operation. Call on the
  /// scheduler's thread.
  fileprivate func drainMicrotasksAfterEachOperation(of runtime: JavaScriptRuntime) {
    state.afterEachOperation = { [weak runtime] in
      guard let runtime else {
        return
      }
      JavaScriptActor.assumeIsolated {
        // React Native reports these errors to its JavaScript error handler, which tests don't have.
        try? runtime.drainMicrotasks()
      }
    }
  }

  /// Creates a runtime on the scheduler's thread and wraps it in a non-owning runtime whose scheduled
  /// work dispatches back to that thread.
  func makeRuntime() async -> TestRuntime {
    let owningRuntime = await run {
      let owningRuntime = JavaScriptRuntime()
      self.drainMicrotasksAfterEachOperation(of: owningRuntime)
      return owningRuntime
    }
    let runtime = await run {
      owningRuntime.withUnsafePointee { runtimePointer in
        JavaScriptRuntime(
          unsafePointer: runtimePointer,
          scheduler: self.opaquePointer,
          dispatchTask: unsafeBitCast(scheduleOnTestRuntime, to: UnsafeRawPointer.self)
        )
      }
    }
    return TestRuntime(scheduler: self, owningRuntime: owningRuntime, runtime: runtime)
  }

  fileprivate final class State: @unchecked Sendable {
    private let condition = NSCondition()
    private let ready = DispatchSemaphore(value: 0)
    private var operations: [() -> Void] = []
    private var isStopped = false

    /// Runs on the scheduler's thread after each operation, like the microtask checkpoint that React
    /// Native's runtime scheduler performs after each task. Set and read only on that thread.
    var afterEachOperation: (() -> Void)?

    /// The thread that runs the operations. Set before ``waitUntilReady()`` returns.
    private(set) var thread: Thread?

    /// Returns `false` when the scheduler is stopped, which drops `operation`.
    @discardableResult
    func schedule(_ operation: @escaping () -> Void) -> Bool {
      condition.lock()
      guard !isStopped else {
        condition.unlock()
        return false
      }
      operations.append(operation)
      condition.broadcast()
      condition.unlock()
      return true
    }

    func waitUntilQueued(_ count: Int) {
      condition.lock()
      while operations.count < count && !isStopped {
        condition.wait()
      }
      condition.unlock()
    }

    func waitUntilReady() {
      ready.wait()
    }

    func stop() {
      condition.lock()
      isStopped = true
      condition.signal()
      condition.unlock()
    }

    func run() {
      thread = Thread.current
      ready.signal()

      while true {
        condition.lock()
        while operations.isEmpty && !isStopped {
          condition.wait()
        }
        if isStopped {
          condition.unlock()
          return
        }
        let operation = operations.removeFirst()
        condition.unlock()

        operation()
        afterEachOperation?()
      }
    }
  }
}

/// A runtime bound to a ``TestRuntimeScheduler``. Holds the owning runtime and the scheduler so both
/// outlive the non-owning wrapper that tests use.
struct TestRuntime: Sendable {
  let scheduler: TestRuntimeScheduler
  private let runtimes: TestRuntimeLifetime

  init(scheduler: TestRuntimeScheduler, owningRuntime: JavaScriptRuntime, runtime: JavaScriptRuntime) {
    self.scheduler = scheduler
    self.runtimes = TestRuntimeLifetime(scheduler: scheduler, owningRuntime: owningRuntime, runtime: runtime)
  }

  var runtime: JavaScriptRuntime {
    return runtimes.runtime
  }
}

/// Owns the runtimes of a ``TestRuntime`` and releases them on the scheduler's thread when the last copy
/// of the ``TestRuntime`` goes away, as React Native destroys its runtime on the JavaScript thread. A
/// release on another thread would run the teardown sweep while the scheduler's thread can still run a
/// task of the runtime.
private final class TestRuntimeLifetime: @unchecked Sendable {
  private let scheduler: TestRuntimeScheduler
  private var owningRuntime: JavaScriptRuntime?
  private var wrapper: JavaScriptRuntime?

  init(scheduler: TestRuntimeScheduler, owningRuntime: JavaScriptRuntime, runtime: JavaScriptRuntime) {
    self.scheduler = scheduler
    self.owningRuntime = owningRuntime
    self.wrapper = runtime
  }

  var runtime: JavaScriptRuntime {
    return wrapper!
  }

  deinit {
    let runtimes = ReleasedRuntimes(wrapper: wrapper, owningRuntime: owningRuntime)
    wrapper = nil
    owningRuntime = nil
    scheduler.runAndWait {
      runtimes.release()
    }
  }

  /// Carries the runtimes to the scheduler's thread, which releases the wrapper first and then the
  /// owning runtime.
  private final class ReleasedRuntimes: @unchecked Sendable {
    private var wrapper: JavaScriptRuntime?
    private var owningRuntime: JavaScriptRuntime?

    init(wrapper: JavaScriptRuntime?, owningRuntime: JavaScriptRuntime?) {
      self.wrapper = wrapper
      self.owningRuntime = owningRuntime
    }

    func release() {
      wrapper = nil
      owningRuntime = nil
    }
  }
}

extension TestRuntime {
  /// Starts an async test body on the runtime's JavaScript thread, as a task of the scheduler. The
  /// scheduler drains the microtask queue after each task, like React Native does, so promise reactions
  /// run once the body suspends. `JavaScriptPromise.await()` and the APIs built on it resume the body
  /// off the JavaScript thread, so work that touches the runtime after them goes through `execute`.
  func run(_ body: @escaping @Sendable @JavaScriptActor (JavaScriptRuntime) async throws -> Void) async throws {
    let runtime = self.runtime
    try await runtime.execute { () async throws in
      try await body(runtime)
    }
  }
}

/// Carries a non-`Sendable`, possibly non-copyable value out of a ``TestRuntimeScheduler/runIsolated(_:)``
/// block. A class so that a `~Copyable` value can ride through the copyable generics of Swift
/// concurrency. The value is only ever used on the scheduler's thread or after the runtime is idle,
/// which is what makes this sound in the tests that use it.
final class UncheckedSendable<Value: ~Copyable>: @unchecked Sendable {
  let value: Value

  init(value: consuming Value) {
    self.value = value
  }
}

/// The `dispatchTask` function that a runtime gets: it hands the host a task and the function that runs,
/// retains and releases it (see `RuntimeScheduler.h`).
typealias HostDispatchTask =
  @convention(c) (
    UnsafeMutableRawPointer?, Int32, UnsafeMutableRawPointer, @convention(c) (UnsafeMutableRawPointer, Int32) -> Void
  ) -> Void

/// A task that a runtime handed to a test host. It releases the task when it is dropped, also when it
/// never ran, as React Native's host does.
final class HostTask: @unchecked Sendable {
  private let task: UnsafeMutableRawPointer
  private let performAction: @convention(c) (UnsafeMutableRawPointer, Int32) -> Void

  init(_ task: UnsafeMutableRawPointer, _ performAction: @convention(c) (UnsafeMutableRawPointer, Int32) -> Void) {
    self.task = task
    self.performAction = performAction
  }

  func run() {
    performAction(task, 0)
  }

  /// Retains the task once more and returns a second owner, like a C++ host that copies its
  /// `std::function`. Run only one of the two.
  func copy() -> HostTask {
    performAction(task, 1)
    return HostTask(task, performAction)
  }

  deinit {
    performAction(task, 2)
  }
}

let scheduleOnTestRuntime: HostDispatchTask = { schedulerPointer, _, task, performAction in
  let hostTask = HostTask(task, performAction)
  guard let schedulerPointer else {
    return
  }
  let state = Unmanaged<TestRuntimeScheduler.State>.fromOpaque(schedulerPointer).takeUnretainedValue()
  state.schedule {
    hostTask.run()
  }
}

/// A host dispatch function like ``scheduleOnTestRuntime``. When a thread other than the scheduler's thread
/// dispatches a task, it returns only after the task ran, so that thread continues after the JavaScript thread.
let scheduleOnTestRuntimeAndWait: HostDispatchTask = { schedulerPointer, priority, task, performAction in
  guard let schedulerPointer else {
    performAction(task, 2)
    return
  }
  let state = Unmanaged<TestRuntimeScheduler.State>.fromOpaque(schedulerPointer).takeUnretainedValue()
  guard Thread.current !== state.thread else {
    scheduleOnTestRuntime(schedulerPointer, priority, task, performAction)
    return
  }
  let hostTask = HostTask(task, performAction)
  let ran = DispatchSemaphore(value: 0)
  let isQueued = state.schedule {
    hostTask.run()
    ran.signal()
  }
  if isQueued {
    ran.wait()
  }
}

/// A host dispatch function that drops every task without running it, like React Native's host after
/// the React instance destroyed its scheduler.
let dropOnTestRuntime: HostDispatchTask = { _, _, task, performAction in
  performAction(task, 2)
}

/// A host dispatch function that copies each task, like a C++ host that copies its `std::function`: it
/// retains the task and releases the reference it got, then runs and releases the copy like
/// ``scheduleOnTestRuntime``.
let copyOnTestRuntime: HostDispatchTask = { schedulerPointer, priority, task, performAction in
  performAction(task, 1)
  performAction(task, 2)
  scheduleOnTestRuntime(schedulerPointer, priority, task, performAction)
}

/// A runtime on a ``TestRuntimeScheduler``'s thread that a test releases at a chosen point, to check
/// what happens to work that was queued while the runtime was alive and runs after it is gone.
final class ReleasableTestRuntime: @unchecked Sendable {
  let scheduler = TestRuntimeScheduler()
  private var owningRuntime: JavaScriptRuntime?
  private(set) var runtime: JavaScriptRuntime?

  /// - `schedulerPointer`: opaque pointer passed to `dispatch`. Defaults to `scheduler.opaquePointer`.
  /// - `dispatch`: the host dispatch function the runtime gets. Pass ``dropOnTestRuntime`` to check what
  ///   happens when the host drops tasks.
  init(
    schedulerPointer: UnsafeMutableRawPointer? = nil,
    dispatch: HostDispatchTask = scheduleOnTestRuntime
  ) async {
    let pointerBox = UncheckedSendable(value: schedulerPointer)
    let runtimes = await scheduler.run { [scheduler] in
      let owningRuntime = JavaScriptRuntime()
      scheduler.drainMicrotasksAfterEachOperation(of: owningRuntime)
      let runtime = owningRuntime.withUnsafePointee { runtimePointer in
        JavaScriptRuntime(
          unsafePointer: runtimePointer,
          scheduler: pointerBox.value ?? scheduler.opaquePointer,
          dispatchTask: unsafeBitCast(dispatch, to: UnsafeRawPointer.self)
        )
      }
      return UncheckedSendable(value: (owningRuntime, runtime))
    }
    self.owningRuntime = runtimes.value.0
    self.runtime = runtimes.value.1
  }

  /// Holds the JavaScript thread, calls `enqueue` on another thread and waits until it queued its work,
  /// then releases the runtime on the JavaScript thread, so the queued work runs after the runtime is
  /// gone. Returns once that work ran.
  func releaseRuntime(afterQueueing enqueue: @escaping @Sendable () -> Void) async {
    let isHolding = DispatchSemaphore(value: 0)
    let release = DispatchSemaphore(value: 0)
    scheduler.schedule {
      isHolding.signal()
      release.wait()
      self.runtime = nil
    }
    // The waits block, so they run on a thread of their own rather than in this async context.
    await withCheckedContinuation { (finished: CheckedContinuation<Void, Never>) in
      Thread.detachNewThread { [scheduler] in
        isHolding.wait()
        Thread.detachNewThread(enqueue)
        scheduler.waitUntilQueued(1)
        release.signal()
        // Queued behind the work that `enqueue` queued, so it resumes the test after that work ran.
        scheduler.schedule {
          finished.resume()
        }
      }
    }
  }

  /// Releases the owning runtime on the JavaScript thread. Call at the end of the test.
  func tearDown() async {
    await scheduler.run {
      self.runtime = nil
      self.owningRuntime = nil
    }
  }
}

/// Emulates the mutex of React Native's `RuntimeScheduler`, which `scheduleTask` takes and which is not
/// reentrant. `RuntimeScheduler_Modern::clearQueues()` destroys the queued tasks while it holds that
/// mutex, so work that the destruction of a task schedules from the same thread would deadlock the
/// JavaScript thread. A dispatch from another thread only waits for the mutex. A test holds the lock
/// around such a destruction, and ``scheduleOnTestRuntimeUnlessHostLocked`` counts the dispatches
/// that would deadlock instead of blocking.
final class TestHostSchedulerLock: @unchecked Sendable {
  private let lock = NSLock()
  private var holderThread: Thread?
  private var blockedDispatches = 0

  /// Number of dispatches that arrived on the holding thread while the lock was held.
  var blockedDispatchCount: Int {
    lock.withLock { blockedDispatches }
  }

  func acquire() {
    lock.withLock { holderThread = Thread.current }
  }

  func release() {
    lock.withLock { holderThread = nil }
  }

  /// Returns `true` and counts the dispatch when the calling thread holds the lock.
  fileprivate func blocksDispatch() -> Bool {
    lock.withLock {
      let isReentrant = holderThread === Thread.current
      if isReentrant {
        blockedDispatches += 1
      }
      return isReentrant
    }
  }
}

let testHostSchedulerLock = TestHostSchedulerLock()

/// A host dispatch function like ``scheduleOnTestRuntime`` that drops, and counts, the tasks that the
/// thread holding ``testHostSchedulerLock`` dispatches, where React Native's scheduler would deadlock.
let scheduleOnTestRuntimeUnlessHostLocked: HostDispatchTask = { schedulerPointer, priority, task, performAction in
  if testHostSchedulerLock.blocksDispatch() {
    performAction(task, 2)
    return
  }
  scheduleOnTestRuntime(schedulerPointer, priority, task, performAction)
}

/// Counts the tasks that a runtime dispatches through ``scheduleOnTestRuntimeCounting``.
final class TestDispatchCounter: @unchecked Sendable {
  private let lock = NSLock()
  private var dispatches = 0
  private var holdsNextDispatch = false
  private var heldDispatchGate: DispatchSemaphore?

  var count: Int {
    lock.withLock { dispatches }
  }

  /// Makes the next dispatch wait until ``releaseHeldDispatch()``. Work that the runtime batches while
  /// that dispatch waits goes into one more dispatch, so a test can count the batches without depending
  /// on thread timing.
  func holdNextDispatch() {
    lock.withLock {
      holdsNextDispatch = true
      heldDispatchGate = DispatchSemaphore(value: 0)
    }
  }

  func releaseHeldDispatch() {
    let gate = lock.withLock {
      holdsNextDispatch = false
      defer { heldDispatchGate = nil }
      return heldDispatchGate
    }
    gate?.signal()
  }

  fileprivate func dispatch() {
    let gate: DispatchSemaphore? = lock.withLock {
      dispatches += 1
      guard holdsNextDispatch else {
        return nil
      }
      holdsNextDispatch = false
      return heldDispatchGate
    }
    gate?.wait()
  }
}

let testDispatchCounter = TestDispatchCounter()

/// A host dispatch function like ``scheduleOnTestRuntime`` that counts each task in
/// ``testDispatchCounter``.
let scheduleOnTestRuntimeCounting: HostDispatchTask = { schedulerPointer, priority, task, performAction in
  testDispatchCounter.dispatch()
  scheduleOnTestRuntime(schedulerPointer, priority, task, performAction)
}

/// Captures scheduled host tasks without running them, so a test can destroy the owning runtime
/// before dropping the queued closures (the reload / dying-scheduler UAF scenario), or flush them
/// manually on the JavaScript thread at a chosen point.
final class HeldTaskScheduler: @unchecked Sendable {
  private let condition = NSCondition()
  private var tasks: [HostTask] = []

  /// What the runtime gets as its opaque scheduler pointer. A retained reference that is never released,
  /// like ``TestRuntimeScheduler/opaquePointer``: the runtime may dispatch to it after the test dropped
  /// the holder.
  private(set) lazy var opaquePointer: UnsafeMutableRawPointer = Unmanaged.passRetained(self).toOpaque()

  var count: Int {
    condition.lock()
    defer { condition.unlock() }
    return tasks.count
  }

  fileprivate func append(_ task: HostTask) {
    condition.lock()
    tasks.append(task)
    condition.broadcast()
    condition.unlock()
  }

  /// Blocks the calling thread until at least `target` tasks are held. Returns `false` when that doesn't
  /// happen within `timeout` seconds, so a test that lost a task fails instead of blocking its thread.
  func waitUntilCount(_ target: Int, timeout: TimeInterval = 10) -> Bool {
    condition.lock()
    defer { condition.unlock() }
    let deadline = Date(timeIntervalSinceNow: timeout)
    while tasks.count < target {
      if !condition.wait(until: deadline) {
        return tasks.count >= target
      }
    }
    return true
  }

  /// Runs and removes all currently held tasks on the calling thread.
  func runAll() {
    condition.lock()
    let drained = tasks
    tasks.removeAll()
    condition.unlock()
    for task in drained {
      task.run()
    }
  }

  /// Drops all held tasks without running them. Each task is released, as React Native's host does.
  func dropAll() {
    condition.lock()
    let drained = tasks
    tasks.removeAll()
    condition.unlock()
    _ = consume drained
  }
}

/// A host dispatch function that keeps every task in the ``HeldTaskScheduler`` passed as
/// `schedulerPointer` without running it.
let holdOnTestRuntime: HostDispatchTask = { schedulerPointer, _, task, performAction in
  let hostTask = HostTask(task, performAction)
  guard let schedulerPointer else {
    return
  }
  let holder = Unmanaged<HeldTaskScheduler>.fromOpaque(schedulerPointer).takeUnretainedValue()
  holder.append(hostTask)
}
