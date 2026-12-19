package expo.modules

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationStartInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import android.os.Process
import androidx.annotation.RequiresApi
import androidx.annotation.UiThread
import com.facebook.react.ReactApplication
import com.facebook.react.common.build.ReactBuildConfig
import expo.modules.core.interfaces.ApplicationLifecycleListener

object ApplicationLifecycleDispatcher {
  private const val START_REACT_HOST_EARLY_KEY = "expo.modules.START_REACT_HOST_EARLY"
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
    // Must run after the listeners. Debug skips it for the dev launcher.
    if (!ReactBuildConfig.DEBUG && shouldStartReactHostEarly(application)) {
      (application as? ReactApplication)?.reactHost?.start()
    }
  }

  // Opt-out with the START_REACT_HOST_EARLY meta-data set to false. Skips push, broadcast and job starts.
  private fun shouldStartReactHostEarly(application: Application): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
      return false
    }
    return runCatching {
      !isOptedOut(application) && isStartedForActivity(application)
    }.getOrDefault(false)
  }

  private fun isOptedOut(application: Application): Boolean =
    application.packageManager
      .getApplicationInfo(application.packageName, PackageManager.GET_META_DATA)
      .metaData
      ?.getBoolean(START_REACT_HOST_EARLY_KEY, true) == false

  @RequiresApi(Build.VERSION_CODES.VANILLA_ICE_CREAM)
  private fun isStartedForActivity(application: Application): Boolean {
    val start = application.getSystemService(ActivityManager::class.java)
      ?.getHistoricalProcessStartReasons(1)
      ?.firstOrNull()
      ?: return false
    return start.pid == Process.myPid() && when (start.reason) {
      ApplicationStartInfo.START_REASON_LAUNCHER,
      ApplicationStartInfo.START_REASON_LAUNCHER_RECENTS,
      ApplicationStartInfo.START_REASON_START_ACTIVITY -> true
      else -> false
    }
  }

  @JvmStatic
  fun onConfigurationChanged(application: Application, newConfig: Configuration) {
    getCachedListeners(application).forEach { it.onConfigurationChanged(newConfig) }
  }
}
