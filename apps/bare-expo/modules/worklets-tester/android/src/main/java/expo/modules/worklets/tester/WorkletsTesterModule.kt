package expo.modules.worklets.tester

import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.jni.worklets.Worklet
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class WorkletsTesterModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WorkletsTesterModule")

    Function("executeWorklet") { worklet: Worklet ->
      worklet.execute(appContext.uiRuntime)
    }

    Function("scheduleWorklet") { worklet: Worklet ->
      worklet.schedule(appContext.uiRuntime)
    }

    Function("executeWorkletWithArgs") { worklet: Worklet ->
      worklet.execute(appContext.uiRuntime, 2026, "worklet", true)
    }

    Function("scheduleWorkletWithArgs") { worklet: Worklet ->
      worklet.schedule(appContext.uiRuntime, 2026, "worklet", true)
    }

    // Runs work on the UI runtime and resolves with whether it ran on the main thread.
    AsyncFunction("isUIRuntimeWorkOnMainThread") { promise: Promise ->
      // The JSI context of the UI runtime schedules its work on that runtime.
      appContext.uiRuntime.jsiContext.scheduleOnJSThread {
        promise.resolve(Looper.getMainLooper().isCurrentThread)
      }
    }
  }
}
