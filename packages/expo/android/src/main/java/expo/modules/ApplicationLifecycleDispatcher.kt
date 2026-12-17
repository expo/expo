package expo.modules

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationStartInfo
import android.content.res.Configuration
import android.os.Build
import androidx.annotation.UiThread
import com.facebook.react.ReactApplication
import com.facebook.react.common.build.ReactBuildConfig
import expo.modules.core.interfaces.ApplicationLifecycleListener

object ApplicationLifecycleDispatcher {
  private var listeners: List<ApplicationLifecycleListener>? = null

  @UiThread
  private fun getCachedListeners(application: Application): List<ApplicationLifecycleListener> {
    return listeners ?: ExpoModulesPackage.packageList
      .flatMap { it.createApplicationLifecycleListeners(application) }
      .also { listeners = it }
  }

  @JvmStatic
  fun onApplicationCreate(application: Application) {
    getCachedListeners(application).forEach { it.onCreate(application) }
    // Must run after the listeners: expo-dev-launcher and expo-updates set up there before the
    // ReactHost is created. Debug builds skip it, so the dev launcher can choose the bundle.
    if (!ReactBuildConfig.DEBUG && isStartedForActivity(application)) {
      (application as? ReactApplication)?.reactHost?.start()
    }
  }

  // A process started for a push, a broadcast or a background job must not create the React instance.
  // Before Android 15, the start reason is not available, so the host is not started early.
  private fun isStartedForActivity(application: Application): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
      return false
    }
    val start = application.getSystemService(ActivityManager::class.java)
      ?.getHistoricalProcessStartReasons(1)
      ?.firstOrNull()
      ?: return false
    return start.startupState == ApplicationStartInfo.STARTUP_STATE_STARTED &&
      start.startComponent == ApplicationStartInfo.START_COMPONENT_ACTIVITY
  }

  @JvmStatic
  fun onConfigurationChanged(application: Application, newConfig: Configuration) {
    getCachedListeners(application).forEach { it.onConfigurationChanged(newConfig) }
  }
}
