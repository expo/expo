package expo.modules.v2

import com.facebook.react.ReactPackage
import com.facebook.react.ViewManagerOnDemandReactPackage
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager
import io.github.expo.modules.v2.react.views.ExpoViewManager

/**
 * Gives React Native the view managers of the Expo Modules v2 views. They are created on demand:
 * the modules are attached after React Native gets its packages.
 */
class ExpoModulesV2ViewsPackage : ReactPackage, ViewManagerOnDemandReactPackage {
  override fun getViewManagerNames(reactContext: ReactApplicationContext): Collection<String> =
    ExpoModulesV2Host.viewNames()

  override fun createViewManager(
    reactContext: ReactApplicationContext,
    viewManagerName: String
  ): ViewManager<*, *>? =
    ExpoModulesV2Host.viewDefinition(viewManagerName)?.let { ExpoViewManager(it) }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
