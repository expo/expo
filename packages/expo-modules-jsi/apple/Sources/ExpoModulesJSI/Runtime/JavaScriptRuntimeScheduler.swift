// Copyright 2026-present 650 Industries. All rights reserved.

internal import ExpoModulesJSI_Cxx
import Foundation
import os

extension JavaScriptRuntime {
  /// Runs work on the runtime's JavaScript thread. The only implementation of `schedule`,
  /// `runOrSchedule` and `execute`: ``JavaScriptRuntime`` forwards to it, and promises and callbacks
  /// hold it instead of the runtime.
  ///
  /// Safe to use from any thread, also after the runtime is gone. It reads the runtime only on the
  /// JavaScript thread, where the runtime's `deinit` runs too. When the runtime is gone, work is
  /// dropped and `execute` throws ``JavaScriptCallback/RuntimeLostError``. `execute` also throws it
  /// when the host drops the task without running it.
  ///
  /// Keep it instead of the runtime to run work on the JavaScript thread later, from any thread. It
  /// doesn't keep the runtime alive. It's a helper for `expo-modules-core`, so it isn't part of the
  /// public API.
  ///
  /// Without a host scheduler (``supportsAsyncScheduling`` is `false`), work runs on the calling
  /// thread, so the caller must not race the runtime's `deinit`.
  @_spi(Internal)
  public final class Scheduler: @unchecked Sendable {
    private let pointee: expo.RuntimeScheduler
    private let handle: JavaScriptRuntimeHandle

    /// Releases that `scheduleRelease` collected on the JavaScript thread and that no task runs yet.
    private let pendingReleases = OSAllocatedUnfairLock<[@JavaScriptActor (JavaScriptRuntime) -> Void]>(
      uncheckedState: []
    )

    /// Shared lock for cross-thread promise state (`JavaScriptPromise.LongLivedState`), kept on the
    /// scheduler rather than per promise so creating a promise avoids an extra lock allocation.
    internal let promiseStateLock = OSAllocatedUnfairLock()

    /// Captured at construction time, which runs on the JavaScript thread.
    private let jsThreadID: UInt64 = {
      var id: UInt64 = 0
      pthread_threadid_np(nil, &id)
      return id
    }()

    internal init(_ pointee: expo.RuntimeScheduler, handle: JavaScriptRuntimeHandle) {
      self.pointee = pointee
      self.handle = handle
    }

    /// Whether the runtime may still be alive. Safe from any thread: `false` is final, `true` may be stale.
    @_spi(Internal)
    @inline(__always)
    public var mayBeAlive: Bool {
      return pointee.isRuntimeAlive()
    }

    /// Called from the runtime's `deinit` and teardown sweep.
    internal func markRuntimeGone() {
      pointee.markRuntimeGone()
    }

    internal var supportsAsyncScheduling: Bool {
      return pointee.supportsAsyncScheduling()
    }

    /// Runs `body` inline when the scheduler has no host queue (standalone runtimes), returning
    /// `true`. Returns `false` when the host schedules tasks asynchronously.
    @inline(__always)
    internal func runIfSync(_ body: @JavaScriptActor (JavaScriptRuntime) -> Void) -> Bool {
      guard !supportsAsyncScheduling else {
        return false
      }
      JavaScriptActor.assumeIsolated {
        guard mayBeAlive, let runtime = handle.runtime else {
          return
        }
        body(runtime)
      }
      return true
    }

    /// Whether the calling thread is the runtime's JavaScript thread.
    @_spi(Internal)
    @inline(__always)
    public func isOnJavaScriptThread() -> Bool {
      var current: UInt64 = 0
      pthread_threadid_np(nil, &current)
      return current == jsThreadID
    }

    /// Hands `body` to the host scheduler as a task. Without a host scheduler, `body` runs right away on
    /// the calling thread, without a task.
    @inline(__always)
    private func scheduleTask(_ priority: expo.RuntimeScheduler.Priority, _ body: @escaping () -> Void) {
      guard pointee.supportsAsyncScheduling() else {
        body()
        return
      }
      let task = Unmanaged.passRetained(ScheduledTask(body)).toOpaque()
      pointee.scheduleTask(priority, task, performScheduledTask)
    }

    // MARK: - Closures without the runtime

    // The hot functions are `@inline(__always)`: one more call level measured about 10 ns more for
    // each promise or callback release.

    @inline(__always)
    internal func schedule(
      priority: JavaScriptRuntime.SchedulerPriority = .normal,
      _ closure: @escaping @JavaScriptActor () -> sending Void
    ) {
      let cxxPriority = expo.RuntimeScheduler.Priority(rawValue: priority.rawValue) ?? .NormalPriority
      scheduleTask(cxxPriority) { [self] in
        JavaScriptActor.assumeIsolated {
          guard self.mayBeAlive && self.handle.isAlive else {
            return
          }
          closure()
        }
      }
    }

    internal func schedule(
      priority: JavaScriptRuntime.SchedulerPriority = .normal,
      _ closure: @escaping @JavaScriptActor () async throws -> Void
    ) {
      schedule(priority: priority) { () -> Void in
        Task.immediate_polyfill {
          try await closure()
        }
      }
    }

    @inline(__always)
    internal func runOrSchedule(
      priority: JavaScriptRuntime.SchedulerPriority = .normal,
      _ closure: @escaping @JavaScriptActor () -> Void
    ) {
      if isOnJavaScriptThread() {
        JavaScriptActor.assumeIsolated {
          guard mayBeAlive && handle.isAlive else {
            return
          }
          closure()
        }
      } else {
        schedule(priority: priority, closure)
      }
    }

    @available(*, noasync)
    @inline(__always)
    internal func execute<R: Sendable>(_ closure: @escaping @JavaScriptActor () throws -> R) throws -> sending R {
      if isOnJavaScriptThread() {
        return try JavaScriptActor.assumeIsolated {
          try checkAlive()
          return try closure()
        }
      }
      guard mayBeAlive else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      let waiter = ThreadWaiter<R>()
      scheduleTask(.ImmediatePriority) { [completion = BlockingCompletion(waiter)] in
        completion.finish(
          Result {
            try JavaScriptActor.assumeIsolated {
              try self.checkAlive()
              return try closure()
            }
          }
        )
      }
      return try waiter.wait().get()
    }

    @inline(__always)
    internal func execute<R: Sendable>(_ closure: @escaping @JavaScriptActor () throws -> R) async throws -> sending R {
      if isOnJavaScriptThread() {
        return try JavaScriptActor.assumeIsolated {
          try checkAlive()
          return try closure()
        }
      }
      guard mayBeAlive else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      return try await withUnsafeThrowingContinuation { continuation in
        scheduleTask(.ImmediatePriority) { [completion = ContinuationCompletion(continuation)] in
          completion.finish(
            Result {
              try JavaScriptActor.assumeIsolated {
                try self.checkAlive()
                return try closure()
              }
            }
          )
        }
      }
    }

    // The tasks below start isolated to `JavaScriptActor`, which saves an executor hop.

    @available(*, noasync)
    internal func execute<R: Sendable>(_ closure: @escaping @JavaScriptActor () async throws -> R) throws -> sending R {
      guard mayBeAlive else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      let runInline = isOnJavaScriptThread()
      let waiter = ThreadWaiter<R>()

      func run(_ completion: BlockingCompletion<R>) {
        Task.immediate_polyfill(priority: .high) { @JavaScriptActor in
          do {
            try self.checkAlive()
            completion.finish(.success(try await closure()))
          } catch {
            completion.finish(.failure(error))
          }
        }
      }
      if runInline {
        run(BlockingCompletion(waiter))
      } else {
        scheduleTask(.ImmediatePriority) { [completion = BlockingCompletion(waiter)] in
          run(completion)
        }
      }
      return try waiter.wait().get()
    }

    internal func execute<R: Sendable>(_ closure: @escaping @JavaScriptActor () async throws -> R) async throws
      -> sending R
    {
      guard mayBeAlive else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      if isOnJavaScriptThread() {
        try JavaScriptActor.assumeIsolated { try checkAlive() }
        // A caller isolated to `JavaScriptActor` awaits the closure on its own executor, with no new
        // task. A task started here would run its first job inside the caller's job, which aborts on
        // iOS 17 with "freed pointer was not the last allocation".
        return try await closure()
      }
      return try await withUnsafeThrowingContinuation { continuation in
        scheduleTask(.ImmediatePriority) { [completion = ContinuationCompletion(continuation)] in
          Task.immediate_polyfill(priority: .high) { @JavaScriptActor in
            do {
              try self.checkAlive()
              completion.finish(.success(try await closure()))
            } catch {
              completion.finish(.failure(error))
            }
          }
        }
      }
    }

    // MARK: - Closures that take the runtime

    // For code that runs off the JavaScript thread without holding the runtime, like promises and
    // callbacks. The runtime is read on the JavaScript thread and passed to the closure.

    /// The queue that `scheduleRelease` schedules from when it runs on the JavaScript thread. It is
    /// serial, so at most one thread waits for React Native's scheduler mutex. It runs at the QoS of
    /// the main and JavaScript threads, which take the same mutex: the mutex is a `std::shared_mutex`,
    /// which the kernel can't priority-boost, so at a lower QoS other work can preempt this queue while
    /// it holds the mutex, and the main thread waits until this queue runs again.
    private static let releaseQueue = DispatchQueue(label: "expo.modules.jsi.release", qos: .userInteractive)

    /// Schedules the release of a value's state from its `deinit`. On the JavaScript thread, it must not
    /// schedule directly: React Native's scheduler destroys its queued tasks while it holds the mutex
    /// that scheduling takes, when a JavaScript error clears the queues, so a value dropped with a task
    /// would deadlock the JavaScript thread. So it adds the release to a batch, and the release queue
    /// schedules one task for the batch. The batch is taken before its task is scheduled, so each
    /// release runs after a resolve or call that was queued before its value was dropped.
    internal func scheduleRelease(_ body: @escaping @JavaScriptActor (JavaScriptRuntime) -> Void) {
      guard supportsAsyncScheduling && isOnJavaScriptThread() else {
        schedule(body)
        return
      }
      // `withLockUnchecked`, because the closures are not `Sendable`.
      let startsBatch = pendingReleases.withLockUnchecked { pendingReleases in
        pendingReleases.append(body)
        return pendingReleases.count == 1
      }
      guard startsBatch else {
        return
      }
      Self.releaseQueue.async {
        let batch = self.pendingReleases.withLockUnchecked { pendingReleases in
          defer { pendingReleases.removeAll() }
          return pendingReleases
        }
        self.schedule { runtime in
          for release in batch {
            release(runtime)
          }
        }
      }
    }

    /// Schedules `body` to run on the JavaScript thread with the runtime. The work is dropped when the
    /// runtime is gone.
    @_spi(Internal)
    @inline(__always)
    public func schedule(
      priority: JavaScriptRuntime.SchedulerPriority = .normal,
      _ body: @escaping @JavaScriptActor (JavaScriptRuntime) -> Void
    ) {
      let cxxPriority = expo.RuntimeScheduler.Priority(rawValue: priority.rawValue) ?? .NormalPriority
      scheduleTask(cxxPriority) { [self] in
        JavaScriptActor.assumeIsolated {
          guard self.mayBeAlive, let runtime = self.handle.runtime else {
            return
          }
          body(runtime)
        }
      }
    }

    /// Schedules `body` to run on the JavaScript thread with the runtime, in a task that starts there. The
    /// work is dropped when the runtime is gone.
    internal func schedule(
      priority: JavaScriptRuntime.SchedulerPriority = .normal,
      _ body: @escaping @JavaScriptActor (JavaScriptRuntime) async throws -> Void
    ) {
      schedule(priority: priority) { (runtime: JavaScriptRuntime) -> Void in
        Task.immediate_polyfill {
          try await body(runtime)
        }
      }
    }

    @inline(__always)
    internal func runOrSchedule(
      priority: JavaScriptRuntime.SchedulerPriority = .normal,
      _ body: @escaping @JavaScriptActor (JavaScriptRuntime) -> Void
    ) {
      if isOnJavaScriptThread() {
        JavaScriptActor.assumeIsolated {
          guard mayBeAlive, let runtime = handle.runtime else {
            return
          }
          body(runtime)
        }
      } else {
        schedule(priority: priority, body)
      }
    }

    /// Runs `body` with the runtime on the JavaScript thread and returns its result. On another thread,
    /// it blocks until the JavaScript thread runs `body`. Throws ``JavaScriptCallback/RuntimeLostError``
    /// when the runtime is gone.
    @_spi(Internal)
    @available(*, noasync)
    @inline(__always)
    public func execute<R: Sendable>(_ body: @escaping @JavaScriptActor (JavaScriptRuntime) throws -> R) throws
      -> sending R
    {
      if isOnJavaScriptThread() {
        return try JavaScriptActor.assumeIsolated {
          return try body(try liveRuntime())
        }
      }
      guard mayBeAlive else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      let waiter = ThreadWaiter<R>()
      scheduleTask(.ImmediatePriority) { [completion = BlockingCompletion(waiter)] in
        completion.finish(Result { try JavaScriptActor.assumeIsolated { try body(try self.liveRuntime()) } })
      }
      return try waiter.wait().get()
    }

    @inline(__always)
    internal func execute<R: Sendable>(_ body: @escaping @JavaScriptActor (JavaScriptRuntime) throws -> R) async throws
      -> sending R
    {
      if isOnJavaScriptThread() {
        return try JavaScriptActor.assumeIsolated {
          return try body(try liveRuntime())
        }
      }
      guard mayBeAlive else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      return try await withUnsafeThrowingContinuation { continuation in
        scheduleTask(.ImmediatePriority) { [completion = ContinuationCompletion(continuation)] in
          completion.finish(Result { try JavaScriptActor.assumeIsolated { try body(try self.liveRuntime()) } })
        }
      }
    }

    /// The runtime, not retained, when called on the JavaScript thread, or `nil` on any other thread.
    /// Throws ``JavaScriptCallback/RuntimeLostError`` on the JavaScript thread once the runtime is
    /// gone. The runtime stays alive while the JavaScript thread runs the caller.
    @_spi(Internal)
    @inline(__always)
    public func unretainedLiveRuntimeIfOnJavaScriptThread() throws -> Unmanaged<JavaScriptRuntime>? {
      guard isOnJavaScriptThread() else {
        return nil
      }
      guard mayBeAlive, let runtime = handle.unretainedRuntime else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      return runtime
    }

    // MARK: - Liveness on the JavaScript thread

    @JavaScriptActor
    @inline(__always)
    private func checkAlive() throws {
      guard mayBeAlive && handle.isAlive else {
        throw JavaScriptCallback.RuntimeLostError()
      }
    }

    @JavaScriptActor
    @inline(__always)
    private func liveRuntime() throws -> JavaScriptRuntime {
      guard mayBeAlive, let runtime = handle.runtime else {
        throw JavaScriptCallback.RuntimeLostError()
      }
      return runtime
    }
  }
}

/// A closure that the host scheduler runs as a task. The host holds it through the opaque pointer of
/// `Unmanaged`, and `performScheduledTask` runs, retains and releases it.
private final class ScheduledTask: @unchecked Sendable {
  let body: () -> Void

  init(_ body: @escaping () -> Void) {
    self.body = body
  }
}

/// The `PerformTaskAction` that the runtime passes to the host with each task (see `RuntimeScheduler.h`).
private let performScheduledTask: @convention(c) (UnsafeMutableRawPointer, Int32) -> Void = { pointer, action in
  let task = Unmanaged<ScheduledTask>.fromOpaque(pointer)
  switch action {
  case expo.RuntimeScheduler.TaskAction.Run.rawValue:
    task.takeUnretainedValue().body()
  case expo.RuntimeScheduler.TaskAction.Retain.rawValue:
    _ = task.retain()
  case expo.RuntimeScheduler.TaskAction.Release.rawValue:
    task.release()
  default:
    preconditionFailure("The host passed an unknown action \(action) to a scheduled task")
  }
}

/// Delivers the result of a scheduled `execute` call to a thread that waits for it. Only the task
/// holds it, so when the host releases the task without running it (for example, because the React
/// scheduler is gone), `deinit` delivers ``JavaScriptCallback/RuntimeLostError`` and the caller does
/// not wait forever.
private final class BlockingCompletion<R: Sendable>: @unchecked Sendable {
  private let waiter: ThreadWaiter<R>
  private var isFinished = false

  init(_ waiter: ThreadWaiter<R>) {
    self.waiter = waiter
  }

  func finish(_ value: Result<R, any Error>) {
    isFinished = true
    waiter.wake(with: value)
  }

  deinit {
    if !isFinished {
      finish(.failure(JavaScriptCallback.RuntimeLostError()))
    }
  }
}

/// Like ``BlockingCompletion``, for a caller that awaits the result.
private final class ContinuationCompletion<R: Sendable>: @unchecked Sendable {
  private var continuation: UnsafeContinuation<R, any Error>?

  init(_ continuation: UnsafeContinuation<R, any Error>) {
    self.continuation = continuation
  }

  func finish(_ value: sending Result<R, any Error>) {
    continuation?.resume(with: value)
    continuation = nil
  }

  deinit {
    continuation?.resume(throwing: JavaScriptCallback.RuntimeLostError())
  }
}

/// Blocks the thread that creates it in ``wait()`` until another thread delivers a result with ``wake(with:)``.
private final class ThreadWaiter<R: Sendable>: @unchecked Sendable {
  private enum Sleep {
    case runLoop(CFRunLoop, CFRunLoopSource, CFRunLoopMode)
    case semaphore(DispatchSemaphore)
  }

  private static var spinNanoseconds: UInt64 { 20_000 }

  private let result = OSAllocatedUnfairLock<Result<R, any Error>?>(initialState: nil)
  private let sleep: Sleep

  init() {
    // A thread inside its run loop, such as the main thread or the JavaScript thread, keeps running
    // it during the wait, in the same mode: the work the caller waits for may be delivered through
    // it. A source signaled by `wake(with:)` makes the run loop return when the task is done. Other
    // threads, such as dispatch workers, have nothing to run, so they wait on a semaphore.
    let runLoop: CFRunLoop = CFRunLoopGetCurrent()
    guard let mode = CFRunLoopCopyCurrentMode(runLoop) else {
      sleep = .semaphore(DispatchSemaphore(value: 0))
      return
    }
    var context = CFRunLoopSourceContext()
    context.perform = { _ in }
    let source: CFRunLoopSource = CFRunLoopSourceCreate(nil, 0, &context)
    CFRunLoopAddSource(runLoop, source, mode)
    sleep = .runLoop(runLoop, source, mode)
  }

  func wake(with value: Result<R, any Error>) {
    result.withLock { state in
      state = value
    }
    switch sleep {
    case .runLoop(let runLoop, let source, _):
      CFRunLoopSourceSignal(source)
      CFRunLoopWakeUp(runLoop)
    case .semaphore(let semaphore):
      // Makes a system call only when the caller already sleeps in `wait`.
      semaphore.signal()
    }
  }

  private func takeResult() -> Result<R, any Error>? {
    return result.withLock { state in
      if state == nil {
        return nil
      }
      return state.take()
    }
  }

  func wait() -> Result<R, any Error> {
    var finished = takeResult()
    if finished == nil {
      let spinDeadline = clock_gettime_nsec_np(CLOCK_UPTIME_RAW) + Self.spinNanoseconds
      while clock_gettime_nsec_np(CLOCK_UPTIME_RAW) < spinDeadline {
        // Spins on purpose: short tasks finish within a few microseconds, sooner than a sleeping
        // thread wakes up. After the deadline, the thread sleeps below.
        if let value = takeResult() {
          finished = value
          break
        }
      }
    }
    switch sleep {
    case .runLoop(_, let source, let mode):
      defer {
        // Also removes the source from the run loop. A later `wake(with:)` does nothing.
        CFRunLoopSourceInvalidate(source)
      }
      if let finished {
        return finished
      }
      // The timeout is a backstop for a missed wake-up.
      while true {
        if let value = takeResult() {
          return value
        }
        CFRunLoopRunInMode(mode, 0.1, true)
      }
    case .semaphore(let semaphore):
      if let finished {
        return finished
      }
      while true {
        if let value = takeResult() {
          return value
        }
        semaphore.wait()
      }
    }
  }
}
