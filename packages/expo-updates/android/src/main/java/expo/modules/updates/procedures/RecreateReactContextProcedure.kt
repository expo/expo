package expo.modules.updates.procedures

import android.app.Activity
import android.content.Context
import android.util.Log
import expo.modules.updates.launcher.Launcher
import expo.modules.updates.statemachine.UpdatesStateEvent
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.lang.ref.WeakReference

class RecreateReactContextProcedure(
  private val context: Context,
  private val weakActivity: WeakReference<Activity>?,
  private val callback: Launcher.LauncherCallback
) : StateMachineProcedure() {
  override val loggerTimerLabel = "timer-recreate-react-context"

  override suspend fun run(procedureContext: ProcedureContext) {
    val reactHost = resolveReactHostForRestart(context) ?: run inner@{
      callback.onFailure(Exception("Could not reload application. Ensure you have passed the correct instance of ReactApplication into UpdatesController.initialize()."))
      procedureContext.onComplete()
      return
    }

    procedureContext.processStateEvent(UpdatesStateEvent.Restart())
    callback.onSuccess()
    try {
      withContext(Dispatchers.Main) {
        val activity = weakActivity?.get()?.takeUnless { it.isDestroyed || it.isFinishing }
        reactHost.restart(activity, "Restart from RecreateReactContextProcedure")
      }
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      Log.e(TAG, "Error recreating React context", e)
    } finally {
      procedureContext.resetStateAfterRestart()
      procedureContext.onComplete()
    }
  }

  companion object {
    private val TAG = RecreateReactContextProcedure::class.java.simpleName
  }
}
