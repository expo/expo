package expo.modules.devmenu.modules

import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DeviceEventManagerModule
import expo.modules.devmenu.api.DevMenuApi
import expo.modules.devmenu.compose.DevMenuAction
import expo.modules.devmenu.compose.DevMenuState
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.weak

@OptimizedRecord
data class DevMenuCallback(
  @Field
  val name: String,
  @Field
  val shouldCollapse: Boolean = true
) : Record

class DevMenuModule : Module() {
  val currentActivity
    get() = appContext.currentActivity ?: throw Exceptions.MissingActivity()

  private val _viewModel by DevMenuApi.model { currentActivity }
  val viewModel
    get() = _viewModel ?: throw IllegalStateException("Dev Menu is not initialized")

  private fun findViewModelOrNull() = appContext.currentActivity?.let { activity ->
    DevMenuApi.model { activity }.getValue(this, ::viewModel)
  }

  override fun definition() = ModuleDefinition {
    Name("ExpoDevMenu")

    OnCreate {
      val context = appContext.reactContext as? ReactContext
      UiThreadUtil.runOnUiThread {
        findViewModelOrNull()?.onReactContextCreated(context)
      }
    }

    OnDestroy {
      val context = appContext.reactContext as? ReactContext
      UiThreadUtil.runOnUiThread {
        findViewModelOrNull()?.clearForReactContext(context)
      }
    }

    AsyncFunction<Unit>("openMenu") {
      viewModel.onAction(DevMenuAction.Open)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction<Unit>("closeMenu") {
      viewModel.onAction(DevMenuAction.Close)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction<Unit>("hideMenu") {
      viewModel.onAction(DevMenuAction.Close)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setToolsButtonVisible") { visible: Boolean ->
      viewModel.menuPreferences.showFab = visible
      Unit
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("addDevMenuCallbacks") { callbacks: List<DevMenuCallback> ->
      val reactContext = appContext.reactContext as? ReactContext
        ?: throw Exceptions.ReactContextLost()
      val reactContextHolder = reactContext.weak()
      val items = callbacks.map {
        DevMenuState.CustomItem(
          it.name,
          it.shouldCollapse
        ) {
          val eventEmitter = reactContextHolder
            .get()
            ?.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)

          eventEmitter?.emit("registeredCallbackFired", it.name)
        }
      }

      viewModel.updateCustomItems(items)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setAvailableAppKeys") { keys: List<String> ->
      viewModel.updateAvailableAppKeys(keys)
    }.runOnQueue(Queues.MAIN)
  }
}
