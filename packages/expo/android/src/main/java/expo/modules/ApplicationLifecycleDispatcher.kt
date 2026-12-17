package expo.modules

import android.app.Application
import android.content.res.Configuration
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
    if (!ReactBuildConfig.DEBUG) {
      (application as? ReactApplication)?.reactHost?.start()
    }
  }

  @JvmStatic
  fun onConfigurationChanged(application: Application, newConfig: Configuration) {
    getCachedListeners(application).forEach { it.onConfigurationChanged(newConfig) }
  }
}
