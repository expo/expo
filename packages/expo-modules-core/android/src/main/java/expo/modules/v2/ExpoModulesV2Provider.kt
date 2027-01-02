package expo.modules.v2

import io.github.expo.modules.v2.ExpoPackage
import io.github.expo.modules.v2.Module

interface ExpoModulesV2Provider {
  fun getModules(): List<Class<out Module>>

  /**
   * The modules from [getModules] grouped by the npm package that provides them, for `expo.packages`.
   * Local and inline modules are in the `$local` package.
   *
   * The names of the modules must be unique in the whole app, because the packages share one module
   * registry with `expo.modules`. When two modules have the same name, only the first one is installed.
   */
  fun getPackages(): Map<String, ExpoPackage> = emptyMap()
}
