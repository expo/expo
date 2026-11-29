// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation

/// A runtime scheduler that runs the scheduled work on a ``TestJavaScriptThread`` of its own. Pass
/// ``opaquePointer`` and ``dispatchTask`` to `AppContext.setRuntime(_:scheduler:dispatchTask:)` on that thread.
///
/// `expo-modules-jsi` has the same setup for its own tests in `apple/Tests/Support/TestRuntimeScheduler.swift`:
/// it is a SwiftPM package and cannot depend on this pod. Keep the two in sync.
internal final class TestRuntimeScheduler: @unchecked Sendable {
  let thread = TestJavaScriptThread()

  /// The handle the runtime passes back to ``dispatchTask``. A retained thread that is never released, like
  /// the handle React Native's host passes: the runtime may dispatch to it after the scheduler is gone,
  /// for example when a value is released on another thread at the end of a test. The thread drops
  /// work that arrives after it stopped.
  let opaquePointer: UnsafeMutableRawPointer

  init() {
    opaquePointer = Unmanaged.passRetained(thread).toOpaque()
  }

  /// The `void (*)(void *scheduler, int priority, void *task, void (*performAction)(void *task, int action))`
  /// function the runtime calls to schedule work.
  var dispatchTask: UnsafeRawPointer {
    return unsafeBitCast(scheduleOnTestRuntimeScheduler, to: UnsafeRawPointer.self)
  }
}

/// A task that the runtime handed to the scheduler. It releases the task when it is dropped, also when it
/// never ran, as React Native's host does.
private final class HostTask: @unchecked Sendable {
  private let task: UnsafeMutableRawPointer
  private let performAction: @convention(c) (UnsafeMutableRawPointer, Int32) -> Void

  init(_ task: UnsafeMutableRawPointer, _ performAction: @convention(c) (UnsafeMutableRawPointer, Int32) -> Void) {
    self.task = task
    self.performAction = performAction
  }

  func run() {
    performAction(task, 0)
  }

  deinit {
    performAction(task, 2)
  }
}

private let scheduleOnTestRuntimeScheduler:
  @convention(c) (
    UnsafeMutableRawPointer?, Int32, UnsafeMutableRawPointer, @convention(c) (UnsafeMutableRawPointer, Int32) -> Void
  ) -> Void = { schedulerPointer, _, task, performAction in
    let hostTask = HostTask(task, performAction)
    guard let schedulerPointer else {
      return
    }
    let thread = Unmanaged<TestJavaScriptThread>.fromOpaque(schedulerPointer).takeUnretainedValue()
    thread.schedule {
      hostTask.run()
    }
  }
