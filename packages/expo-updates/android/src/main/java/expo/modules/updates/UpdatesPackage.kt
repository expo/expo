package expo.modules.updates

import android.app.Application
import android.content.Context
import androidx.annotation.UiThread
import androidx.annotation.WorkerThread
import com.facebook.react.ReactActivity
import com.facebook.react.ReactHost
import com.facebook.react.bridge.ReactContext
import com.facebook.react.devsupport.interfaces.DevSupportManager
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityHandler
import expo.modules.core.interfaces.ReactNativeHostHandler
import expo.modules.observeinterface.ObserveIntegrationRegistry
import expo.modules.updates.observe.ExpoUpdatesObserveIntegration
import java.lang.ref.WeakReference
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Defines the internal and exported modules for expo-updates, as well as the auto-setup behavior in
 * applicable environments.
 */
class UpdatesPackage : Package {

  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> {
    val handler: ReactNativeHostHandler = object : ReactNativeHostHandler {

      override fun getJSBundleFile(useDeveloperSupport: Boolean): String? {
        return if (UpdatesController.instance.isActiveController) {
          UpdatesController.instance.launchAssetFile
        } else {
          null
        }
      }

      override fun getBundleAssetName(useDeveloperSupport: Boolean): String? {
        return if (UpdatesController.instance.isActiveController) {
          UpdatesController.instance.bundleAssetName
        } else {
          null
        }
      }

      override fun onWillCreateReactInstance(useDeveloperSupport: Boolean) {
        UpdatesController.initialize(context, useDeveloperSupport)
      }

      override fun onDidCreateReactHost(context: Context, reactNativeHost: ReactHost) {
        UpdatesController.instance.reactHost = WeakReference(reactNativeHost)
      }

      override fun onDidCreateDevSupportManager(devSupportManager: DevSupportManager) {
        UpdatesController.instance.onDidCreateDevSupportManager(devSupportManager)
      }

      override fun onDidCreateReactInstance(useDeveloperSupport: Boolean, reactContext: ReactContext) {
        UpdatesController.instance.onDidCreateReactInstance(reactContext)
      }

      override fun handleReactInstanceException(useDeveloperSupport: Boolean, exception: Exception): Boolean =
        UpdatesController.instance.onReactInstanceException(exception)
    }
    return listOf(handler)
  }

  override fun createReactActivityHandlers(activityContext: Context): List<ReactActivityHandler> {
    val handler = object : ReactActivityHandler {
      override fun getDelayLoadAppHandler(activity: ReactActivity, reactHost: ReactHost): ReactActivityHandler.DelayLoadAppHandler? {
        if (!BuildConfig.EX_UPDATES_ANDROID_DELAY_LOAD_APP || isUsingCustomInit) {
          return null
        }
        val context = activity.applicationContext
        val useDeveloperSupport = reactHost.devSupportManager?.devSupportEnabled ?: false
        if (!useDeveloperSupport || isUsingNativeDebug) {
          return ReactActivityHandler.DelayLoadAppHandler { whenReadyRunnable ->
            CoroutineScope(Dispatchers.IO).launch {
              startUpdatesController(context, useDeveloperSupport)
              invokeReadyRunnable(whenReadyRunnable)
            }
          }
        }
        return null
      }

      @WorkerThread
      private suspend fun startUpdatesController(context: Context, useDeveloperSupport: Boolean) {
        withContext(Dispatchers.IO) {
          if (!UpdatesPackage.isUsingCustomInit) {
            UpdatesController.initialize(context, useDeveloperSupport)
            // Call the synchronous `launchAssetFile()` function to wait for updates ready
            UpdatesController.instance.launchAssetFile
          }
        }
      }

      @UiThread
      private suspend fun invokeReadyRunnable(whenReadyRunnable: Runnable) {
        withContext(Dispatchers.Main) {
          whenReadyRunnable.run()
        }
      }
    }

    return listOf(handler)
  }

  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> {
    val handler = object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        super.onCreate(application)
        // Before expo-updates starts, so the integration sees the entries of the whole launch.
        // Without expo-observe, the integration never starts.
        ObserveIntegrationRegistry.shared.register(ExpoUpdatesObserveIntegration())
        if (isRunningAndroidTest()) {
          // Preload updates to prevent Detox ANR
          UpdatesController.initialize(context)
          UpdatesController.instance.launchAssetFile
        }
      }
    }

    return listOf(handler)
  }

  private fun isRunningAndroidTest(): Boolean {
    try {
      Class.forName("androidx.test.espresso.Espresso")
      return true
    } catch (_: ClassNotFoundException) {
    }
    return false
  }

  companion object {
    private val TAG = UpdatesPackage::class.java.simpleName
    val isUsingNativeDebug = BuildConfig.EX_UPDATES_NATIVE_DEBUG
    internal val isUsingCustomInit = BuildConfig.EX_UPDATES_CUSTOM_INIT
  }
}
