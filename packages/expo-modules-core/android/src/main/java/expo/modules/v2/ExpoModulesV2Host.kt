package expo.modules.v2

import com.facebook.react.bridge.ReactApplicationContext
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.logger
import io.github.expo.modules.v2.Module
import io.github.expo.modules.v2.react.ExpoModulesV2React
import io.github.expo.modules.v2.react.ReactRuntime
import io.github.expo.modules.v2.react.views.ExpoViewDefinition
import io.github.expo.modules.v2.react.views.ExpoViewRegistry
import java.lang.reflect.Modifier
import java.util.concurrent.ConcurrentHashMap

class ExpoModulesV2Host {
  private var runtime: ReactRuntime? = null

  fun install(appContext: AppContext, reactContext: ReactApplicationContext): Unit =
    synchronized(this) {
      if (runtime != null) {
        logger.warn("⚠️ Expo Modules v2 was already installed")
        return
      }

      val provider: ExpoModulesV2Provider?
      val modules: List<Module>
      try {
        provider = autolinkedProvider()
        modules = provider?.getModules().orEmpty().map(::instantiate)
      } catch (e: Throwable) {
        logger.error("❌ Cannot collect Expo Modules v2 modules: $e", e)
        return
      }

      val moduleNames = installModules(appContext, reactContext, modules)
      installPackages(appContext, provider, moduleNames)
    }

  fun uninstall() = synchronized(this) {
    runtime?.let(::close)
    runtime = null
  }

  /** Installs the modules on `expo.modules` and returns the names of those that it registered. */
  private fun installModules(
    appContext: AppContext,
    reactContext: ReactApplicationContext,
    modules: List<Module>
  ): Map<Class<out Module>, String> {
    val moduleNames = mutableMapOf<Class<out Module>, String>()
    if (modules.isEmpty()) {
      return moduleNames
    }

    try {
      // Must run before `ReactRuntime` initializes. Its superclass, kolibri's `NativeObject`,
      // otherwise loads the native library under kolibri's default name, which does not exist.
      ExpoModulesV2React.ensureLoaded()
      // The runtime does not own this context, so `close` below closes it too.
      val context = AppExpoContext(appContext, reactContext)
      val attached = ReactRuntime.attach(reactContext, context = context)
      for (module in modules) {
        register(attached, module)?.let { name -> moduleNames[module.javaClass] = name }
      }
      if (moduleNames.isEmpty()) {
        close(attached)
        return moduleNames
      }
      runtime = attached
      registerViews(attached)
      logger.info("✅ Expo Modules v2 installed ${moduleNames.size} module(s) on globalThis.expo.modules")
    } catch (e: Throwable) {
      logger.error("❌ Cannot install Expo Modules v2: $e", e)
    }
    return moduleNames
  }

  /**
   * Installs `expo.packages` with the registered modules of each package. A failure leaves the
   * modules available in `expo.modules`.
   */
  private fun installPackages(
    appContext: AppContext,
    provider: ExpoModulesV2Provider?,
    moduleNames: Map<Class<out Module>, String>
  ) {
    try {
      val packages = provider?.getPackages().orEmpty()
        .mapValues { (packageName, expoPackage) ->
          expoPackage.modules
            .mapNotNull(moduleNames::get)
            .filterNot { isShadowedByClassicModule(appContext, packageName, it) }
        }
        .filterValues { it.isNotEmpty() }

      appContext.runtime.jsiContext.installExpoPackages(
        packages.keys.toTypedArray(),
        packages.values.map { it.toTypedArray() }.toTypedArray()
      )
    } catch (e: Throwable) {
      logger.error("❌ Cannot install Expo Modules v2 packages on globalThis.expo.packages: $e", e)
    }
  }

  // The package objects read their modules from `expo.modules`, which returns the classic module when
  // both APIs have one with the same name. A package must not export the module of another package.
  private fun isShadowedByClassicModule(
    appContext: AppContext,
    packageName: String,
    moduleName: String
  ): Boolean {
    if (!appContext.registry.hasModule(moduleName)) {
      return false
    }
    logger.warn(
      "⚠️ The module '$moduleName' is not available in expo.packages[\"$packageName\"], because another " +
        "module, declared with the Expo Modules API 1.0, has the same name. Rename one of the modules."
    )
    return true
  }

  // Fabric needs the component descriptor of a view before JavaScript renders it, so the views are
  // registered when the modules are, not when React Native asks for their view managers.
  private fun registerViews(runtime: ReactRuntime) {
    for (view in runtime.moduleRegistry.views()) {
      val definition = ExpoViewDefinition.of(view)
      ExpoViewRegistry.register(definition.name, definition.decoder)
      viewDefinitions[definition.name] = definition
    }
  }

  /** Returns the name of the registered module, or null when it cannot be registered. */
  private fun register(runtime: ReactRuntime, module: Module): String? =
    try {
      runtime.moduleRegistry.register(module)
    } catch (e: Throwable) {
      logger.error("❌ Cannot register the Expo Modules v2 module ${module.javaClass.name}: $e", e)
      null
    }

  private fun close(runtime: ReactRuntime) {
    // The same order as a runtime that owns its context: the context first, then the runtime.
    runtime.context.close()
    runtime.close()
  }

  private fun autolinkedProvider(): ExpoModulesV2Provider? =
    try {
      Class.forName(GENERATED_PROVIDER_CLASS)
        .getConstructor()
        .newInstance() as ExpoModulesV2Provider
    } catch (_: ClassNotFoundException) {
      null
    }

  private fun instantiate(moduleClass: Class<out Module>): Module {
    val instanceField = moduleClass.declaredFields.firstOrNull {
      it.name == "INSTANCE" && Modifier.isStatic(it.modifiers)
    }

    if (instanceField != null) {
      instanceField.isAccessible = true
      return instanceField.get(null) as Module
    }

    return moduleClass.getDeclaredConstructor().apply { isAccessible = true }.newInstance()
  }

  companion object {
    private const val GENERATED_PROVIDER_CLASS = "expo.modules.ExpoModulesV2ModuleList"

    // The views of the installed modules, by component name. A definition does not depend on the
    // runtime, so it stays valid when the app reloads.
    private val viewDefinitions = ConcurrentHashMap<String, ExpoViewDefinition<*, *>>()

    internal fun viewNames(): Collection<String> = viewDefinitions.keys

    internal fun viewDefinition(name: String): ExpoViewDefinition<*, *>? = viewDefinitions[name]
  }
}
