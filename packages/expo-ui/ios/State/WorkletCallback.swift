// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore
import ExpoModulesWorklets

/**
 A SharedObject that wraps a Worklet function.
 Passable as a view prop via integer ID — survives React's prop serialization.
 The view resolves it and executes the worklet on the UI runtime.
 */
@SharedObject
internal final class WorkletCallback: SharedObject {
  var worklet: Worklet?

  @JS
  init(_ worklet: Worklet) {
    self.worklet = worklet
    super.init()
  }

  @JS("__expo_ui_shared_object__")
  var isExpoUISharedObject: Bool {
    true
  }

  @JS
  func setWorklet(_ worklet: Worklet) {
    // Dispatch on main thread as callback is read on the main thread
    DispatchQueue.main.async {
      self.worklet = worklet
    }
  }

  func invoke(arguments: [Any] = []) {
    guard let worklet else {
      #if DEBUG
      log.warn("WorkletCallback.invoke: worklet is nil, the callback will not run.")
      #endif
      return
    }
    guard let runtime = appContext?._uiRuntime as? WorkletRuntime else {
      #if DEBUG
      log.warn("WorkletCallback.invoke: UI worklet runtime is not available, the callback will not run.")
      #endif
      return
    }
    worklet.execute(on: runtime, arguments: arguments)
  }
}
