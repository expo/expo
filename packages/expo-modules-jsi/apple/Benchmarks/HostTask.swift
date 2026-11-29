// Copyright 2026-present 650 Industries. All rights reserved.

/// The `dispatchTask` function that a runtime gets: it hands the host a task and the function that runs,
/// retains and releases it (see `RuntimeScheduler.h`). `Tests/Support/TestRuntimeScheduler.swift` has the
/// same types for the tests.
typealias HostDispatchTask =
  @convention(c) (
    UnsafeMutableRawPointer?, Int32, UnsafeMutableRawPointer, @convention(c) (UnsafeMutableRawPointer, Int32) -> Void
  ) -> Void

/// A task that a runtime handed to a benchmark host. It releases the task when it is dropped, also when
/// it never ran, as React Native's host does.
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

  deinit {
    performAction(task, 2)
  }
}
