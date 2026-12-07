package expo.modules.kotlin.activityresult

import android.app.Activity
import android.content.Intent
import androidx.annotation.MainThread
import androidx.annotation.RestrictTo
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.activityaware.AppCompatActivityAware
import expo.modules.kotlin.activityaware.AppCompatActivityAwareHelper
import expo.modules.kotlin.activityaware.OnActivityAvailableListener
import expo.modules.kotlin.activityaware.withActivityAvailable
import expo.modules.kotlin.providers.CurrentActivityProvider
import java.io.Serializable
import java.util.concurrent.atomic.AtomicInteger

/**
 * Manager class that takes care of proper communication with [AppContextActivityResultRegistry]
 * It also monitors the needed lifecycle state using [AppCompatActivityAwareHelper]
 */
class ActivityResultsManager(
  private val currentActivityProvider: CurrentActivityProvider
) : AppContextActivityResultCaller, AppCompatActivityAware {
  companion object {
    /**
     * Called from the host's raw Activity result callback before forwarding to React Native.
     * React can receive the callback before its context or Expo activity listener is installed.
     */
    @MainThread
    @RestrictTo(RestrictTo.Scope.LIBRARY_GROUP)
    fun captureActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      EarlyActivityResults.capture(activity, requestCode, resultCode, data)
    }
  }

  /**
   * Due to the fact that [AppContext] is not coupled directly with the [Activity]'s lifecycle
   * it's impossible to subscribe all [Lifecycle]'s events properly.
   * That forces us to create our own [AppContextActivityResultRegistry].
   */
  private val registry = AppContextActivityResultRegistry(currentActivityProvider)
  private val nextLocalRequestCode = AtomicInteger()

  /**
   * Helper property that allows for waiting for [Activity] creation.
   * It is useful when some Module wants to register itself before the current [Activity] is made available.
   */
  private val activityAwareHelper = AppCompatActivityAwareHelper()

  // region Lifecycle

  @MainThread
  fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    val activity = currentActivityProvider.currentActivity
    if (activity != null) {
      onActivityResult(activity, requestCode, resultCode, data)
    } else {
      registry.dispatchResult(requestCode, resultCode, data)
    }
  }

  @MainThread
  internal fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    EarlyActivityResults.take(activity, requestCode)
    restoreAndReplay(activity)
    registry.dispatchResult(requestCode, resultCode, data)
  }

  /**
   * This function is called every time the [Activity] is resumed.
   */
  @MainThread
  fun onHostResume(activity: AppCompatActivity) {
    restoreAndReplay(activity)
    activityAwareHelper.dispatchOnActivityAvailable(activity)
  }

  @Deprecated("Activity result state is saved when launching an Activity")
  @Suppress("UNUSED_PARAMETER")
  fun onHostDestroy(activity: AppCompatActivity) = Unit

  private fun restoreAndReplay(activity: Activity) {
    registry.restoreInstanceState(activity)
    for ((requestCode, result) in EarlyActivityResults.takeAll(activity)) {
      registry.dispatchResult(requestCode, result.resultCode, result.data)
    }
  }

  // endregion

  // region AppContextActivityResultCaller

  override suspend fun <I : Serializable, O> registerForActivityResult(
    contract: AppContextActivityResultContract<I, O>,
    fallbackCallback: AppContextActivityResultFallbackCallback<I, O>
  ): AppContextActivityResultLauncher<I, O> = registerForActivityResult(
    "AppContext_rq#${nextLocalRequestCode.getAndIncrement()}",
    contract,
    fallbackCallback
  )

  internal suspend fun <I : Serializable, O> registerForActivityResult(
    key: String,
    contract: AppContextActivityResultContract<I, O>,
    fallbackCallback: AppContextActivityResultFallbackCallback<I, O>
  ): AppContextActivityResultLauncher<I, O> =
    withActivityAvailable { activity ->
      registry.restoreInstanceState(activity)
      registry.register(
        key,
        activity,
        contract,
        fallbackCallback
      )
    }

  // endregion

  // region ActivityAware

  override fun addOnActivityAvailableListener(listener: OnActivityAvailableListener) {
    activityAwareHelper.addOnActivityAvailableListener(listener)
  }

  override fun removeOnActivityAvailableListener(listener: OnActivityAvailableListener) {
    activityAwareHelper.removeOnActivityAvailableListener(listener)
  }

  // endregion
}
