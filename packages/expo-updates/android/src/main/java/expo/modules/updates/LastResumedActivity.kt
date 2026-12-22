package expo.modules.updates

import android.app.Activity
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.ReactContext
import java.lang.ref.WeakReference

/**
 * Keeps the Activity that React Native last resumed in. The ReactHost clears its own reference when
 * it is destroyed, for example after a fatal JS error, but a relaunch still needs the Activity.
 */
internal class LastResumedActivity {
  private var weakActivity: WeakReference<Activity>? = null

  fun get(): Activity? = weakActivity?.get()?.takeUnless { it.isDestroyed }

  fun track(reactContext: ReactContext) {
    save(reactContext)
    reactContext.addLifecycleEventListener(object : LifecycleEventListener {
      override fun onHostResume() = save(reactContext)
      override fun onHostPause() {}
      override fun onHostDestroy() {}
    })
  }

  private fun save(reactContext: ReactContext) {
    reactContext.currentActivity?.let { weakActivity = WeakReference(it) }
  }
}
