package expo.modules.screencapture

import android.app.Activity
import android.app.Application
import android.os.Bundle
import android.view.WindowManager
import androidx.annotation.MainThread
import java.util.Collections
import java.util.WeakHashMap

internal class SecureFlagManager : Application.ActivityLifecycleCallbacks {
  // Android can't list an app's open activities, so we track them here. The React activity
  // is already running when the module registers these callbacks, so the caller passes it in
  private val activities = Collections.newSetFromMap<Activity>(WeakHashMap())

  // The activities that got `FLAG_SECURE` from us. A non-React activity may have set the flag
  // on itself, and that flag must stay
  private val securedActivities = Collections.newSetFromMap<Activity>(WeakHashMap())
  private var isScreenCapturePrevented = false

  @MainThread
  fun setScreenCapturePrevented(prevented: Boolean, currentActivity: Activity?) {
    isScreenCapturePrevented = prevented
    if (prevented) {
      (activities + listOfNotNull(currentActivity)).forEach { secure(it) }
    } else {
      (securedActivities + listOfNotNull(currentActivity)).forEach { it.clearSecureFlag() }
      securedActivities.clear()
    }
  }

  @MainThread
  fun release(hostActivity: Activity?) {
    securedActivities.filter { it !== hostActivity }.forEach { it.clearSecureFlag() }
  }

  private fun secure(activity: Activity) {
    val flags = activity.window.attributes.flags
    if ((flags and WindowManager.LayoutParams.FLAG_SECURE) == 0) {
      activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      securedActivities.add(activity)
    }
  }

  override fun onActivityStarted(activity: Activity) {
    activities.add(activity)
    if (isScreenCapturePrevented) {
      secure(activity)
    }
  }

  override fun onActivityDestroyed(activity: Activity) {
    activities.remove(activity)
  }

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit

  override fun onActivityResumed(activity: Activity) = Unit

  override fun onActivityPaused(activity: Activity) = Unit

  override fun onActivityStopped(activity: Activity) = Unit

  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
}

private fun Activity.clearSecureFlag() {
  window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
}
