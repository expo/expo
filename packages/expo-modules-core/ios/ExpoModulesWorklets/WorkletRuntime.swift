// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesJSI
@_spi(Internal) import ExpoModulesCore

public class WorkletRuntime: JavaScriptRuntime, @unchecked Sendable {
  internal let workletHandle: WorkletRuntimeHandle

  public init?(runtimePointer: UnsafeMutableRawPointer) {
    guard let workletHandle = WorkletRuntimeHandle(rawPointer: runtimePointer) else {
      return nil
    }
    // The scheduler of the worklet runtime, so that `schedule` and `execute` run on the thread of the worklet runtime.
    var dispatchTask: UnsafeRawPointer?
    guard
      let scheduler = WorkletsProviderRegistry.shared?.scheduler(runtimePointer: runtimePointer, dispatchTask: &dispatchTask),
      let dispatchTask
    else {
      return nil
    }
    self.workletHandle = workletHandle
    super.init(unsafePointer: runtimePointer, scheduler: scheduler, dispatchTask: dispatchTask)
  }

  // MARK: - Worklet execution

  /**
   Schedules async worklet execution with arguments.
   */
  public func schedule(_ serializable: JavaScriptSerializable, arguments: [Any] = []) {
    workletHandle.scheduleWorklet(serializable, arguments: arguments)
  }

  /**
   Executes worklet synchronously with arguments.
   */
  public func execute(_ serializable: JavaScriptSerializable, arguments: [Any] = []) {
    workletHandle.executeWorklet(serializable, arguments: arguments)
  }
}

@_spi(Internal)
extension WorkletRuntime: JavaScriptRuntimeLocking {
  /**
   Runs `body` on the calling thread while holding the lock of the worklet runtime, which the JavaScript thread
   also takes when it runs a worklet on this runtime.
   */
  public func withLock(_ body: () -> Void) -> Bool {
    return workletHandle.runSync { _ in body() }
  }
}
