package expo.modules.v2

import expo.modules.kotlin.logger
import io.github.expo.modules.v2.ExpoPackage
import io.github.expo.modules.v2.Module

/**
 * Returns the names of the modules that each package has in `expo.packages`. A package without such
 * modules is left out.
 *
 * The package objects read their modules from `expo.modules`, which returns the classic module when
 * both APIs have one with the same name. So a module with the name of a classic module is left out too,
 * because a package must not export the module of another package.
 *
 * @param packages the modules of each package.
 * @param registeredNames names of the modules that the module registry accepted.
 * @param hasClassicModule tells whether a module declared with the Expo Modules API 1.0 has the given name.
 */
internal fun moduleNamesByPackage(
  packages: Map<String, ExpoPackage>,
  registeredNames: Map<Class<out Module>, String>,
  hasClassicModule: (moduleName: String) -> Boolean
): Map<String, List<String>> {
  return packages
    .mapValues { (packageName, expoPackage) ->
      expoPackage.modules
        .mapNotNull(registeredNames::get)
        .filterNot { moduleName ->
          hasClassicModule(moduleName).also { isShadowed ->
            if (isShadowed) {
              warnAboutShadowedModule(packageName, moduleName)
            }
          }
        }
    }
    .filterValues { it.isNotEmpty() }
}

private fun warnAboutShadowedModule(packageName: String, moduleName: String) {
  logger.warn(
    "⚠️ The module '$moduleName' is not available in expo.packages[\"$packageName\"], because another " +
      "module, declared with the Expo Modules API 1.0, has the same name. Rename one of the modules."
  )
}
