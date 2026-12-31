package host.exp.exponent.experience

import android.app.Application
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.react.shell.MainReactPackage
import com.swmansion.worklets.WorkletsPackage
import com.swmansion.reanimated.ReanimatedPackage
import dev.legendapp.synchronousscroll.SynchronousScrollPackage
import host.exp.expoview.Exponent
import versioned.host.exp.exponent.ExpoTurboPackage
import versioned.host.exp.exponent.ExponentPackage

interface ExpoNativeHost {
  var devSupportEnabled: Boolean
  var mainModuleName: String?
}

class ExpoGoReactNativeHost(
  application: Application,
  private val instanceManagerBuilderProperties: Exponent.InstanceManagerBuilderProperties
) : DefaultReactNativeHost(application), ExpoNativeHost {
  override var devSupportEnabled = false
  override var mainModuleName: String? = null

  override fun getUseDeveloperSupport(): Boolean {
    return devSupportEnabled
  }

  public override fun getJSMainModuleName(): String {
    return mainModuleName ?: super.getJSMainModuleName()
  }

  public override fun getJSBundleFile(): String? {
    return instanceManagerBuilderProperties.jsBundlePath
  }

  override val isHermesEnabled = true

  override val isNewArchEnabled = true

  public override fun getPackages(): MutableList<ReactPackage> {
    return mutableListOf(
      // Legend List must register its scroll view manager before React Native’s default.
      SynchronousScrollPackage(),
      MainReactPackage(null),
      WorkletsPackage(),
      ReanimatedPackage(),
      ExponentPackage(
        instanceManagerBuilderProperties.experienceProperties,
        instanceManagerBuilderProperties.manifest,
        // DO NOT EDIT THIS COMMENT - used by versioning scripts
        // When distributing change the following two arguments to nulls
        instanceManagerBuilderProperties.expoPackages,
        instanceManagerBuilderProperties.exponentPackageDelegate,
        instanceManagerBuilderProperties.singletonModules
      ),
      ExpoTurboPackage(
        instanceManagerBuilderProperties.experienceProperties,
        instanceManagerBuilderProperties.manifest
      )
    )
  }
}
