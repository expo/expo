package expo.modules.observeintegrationexample

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.observeinterface.ObserveClient
import expo.modules.observeinterface.ObserveErrorReport
import expo.modules.observeinterface.ObserveIntegration
import expo.modules.observeinterface.ObserveIntegrationRegistry
import expo.modules.observeinterface.ObserveWarningReport

/** Exposes the native part of the example library to the example screen. */
class ObserveIntegrationExample : Module() {
  override fun definition() = ModuleDefinition {
    OnCreate {
      // A real library registers earlier, for example from an application lifecycle listener, so
      // its integration starts at launch. An inline module has no listener, so the example
      // registers when its module is created.
      ExampleObserveIntegration.register()
    }

    // Whether the native integration is set up.
    Property("isNativeIntegrationSetUp") {
      ExampleLibraryLog.hasListener
    }

    // Logs a message in the native part of the example library. Returns whether the integration
    // recorded it.
    Function("log") { level: String, message: String ->
      ExampleLibraryLog.log(level, message)
    }
  }
}

/** The log of the native part of the example library. The integration listens to it. */
object ExampleLibraryLog {
  @Volatile
  private var listener: ((String, String) -> Boolean)? = null

  val hasListener: Boolean
    get() = listener != null

  fun setListener(listener: ((String, String) -> Boolean)?) {
    this.listener = listener
  }

  fun log(level: String, message: String): Boolean = listener?.invoke(level, message) ?: false
}

/**
 * The native integration of the example library, written the way a library that integrates itself
 * with Expo Observe writes it with expo-observe-interface.
 */
class ExampleObserveIntegration : ObserveIntegration {
  override val name = "observe-integration-example"

  override fun setup(config: Map<String, Any?>, observe: ObserveClient): (() -> Unit)? {
    val reportWarnings = config["reportWarnings"] as? Boolean ?: false
    ExampleLibraryLog.setListener { level, message ->
      when {
        level == "error" -> observe.reportError(
          ObserveErrorReport(type = "observe-integration-example.native-error", message = message, code = "ExampleError")
        )
        !reportWarnings -> false
        else -> observe.reportWarning(
          ObserveWarningReport(
            name = "observe-integration-example.native-warning",
            displayName = "Example native warning",
            message = message,
            code = "ExampleWarning"
          )
        )
      }
    }
    return {
      ExampleLibraryLog.setListener(null)
    }
  }

  companion object {
    private val registration by lazy {
      ObserveIntegrationRegistry.shared.register(ExampleObserveIntegration())
    }

    fun register() {
      registration
    }
  }
}
