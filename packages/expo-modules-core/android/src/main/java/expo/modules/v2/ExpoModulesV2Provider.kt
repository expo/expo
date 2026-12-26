package expo.modules.v2

import io.github.expo.modules.v2.ExpoPackage
import io.github.expo.modules.v2.Module

interface ExpoModulesV2Provider {
  fun getModules(): List<Class<out Module>>

  /**
   * The modules from [getModules] grouped by the npm package that provides them, for `expo.packages`.
   * Local and inline modules are in the `$local` package.
   */
  fun getPackages(): Map<String, ExpoPackage> = emptyMap()
}
