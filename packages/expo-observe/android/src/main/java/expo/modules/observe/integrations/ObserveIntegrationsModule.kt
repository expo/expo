package expo.modules.observe.integrations

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.jni.JavaScriptFunction
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Runs the JavaScript integrations that libraries register with `registerObserveIntegration` from
 * expo-observe-interface. The registrations belong to one JavaScript runtime, so they start only
 * after `configure` runs in that runtime, and a reload drops them.
 */
class ObserveIntegrationsModule : Module() {
  // `Any?`, not `Unit`: the converter for `Unit` expects an object and throws on the `undefined`
  // that the callback returns.
  private class Registration(val apply: JavaScriptFunction<Any?>) {
    /** The config JSON of the current setup, or `null` when the integration is not set up. */
    var configJson: String? = null
    var client: IntegrationClient? = null
  }

  /** The host of the native integrations, which also makes the clients. Tests replace it. */
  internal var host: IntegrationHost = IntegrationHost.shared

  // Reentrant, because a setup in JavaScript can register another integration.
  private val lock = Any()

  /** The config JSON of each enabled integration, by name. `null` until `configure` runs in this runtime. */
  private var configs: Map<String, String>? = null
  private val registrations = mutableMapOf<String, Registration>()

  /**
   * The names that libraries pass to `Observe.registerIntegration`, which handle their config in
   * JavaScript.
   */
  private val observeRegisteredIntegrations = mutableSetOf<String>()
  private val warnedIntegrations = mutableSetOf<String>()
  private val mainHandler = Handler(Looper.getMainLooper())

  override fun definition() = ModuleDefinition {
    Name("ObserveIntegrations")

    Constant("apiVersion") {
      API_VERSION
    }

    Constant("minimumApiVersion") {
      MINIMUM_API_VERSION
    }

    // Registers a JavaScript integration. `apply` gets the config JSON and a client to set up the
    // integration, and `null` for both to tear it down. A later registration with the same name
    // replaces the earlier one.
    Function("register") { name: String, apply: JavaScriptFunction<Any?> ->
      synchronized(lock) {
        registrations[name]?.let(::stop)
        registrations[name] = Registration(apply)
        update(name)
      }
    }

    Class("ObserveIntegrationClient", ObserveIntegrationClient::class) {
      Constructor { ->
        throw ObserveIntegrationClientConstructorUnavailableException()
      }

      Function("reportError") { client: ObserveIntegrationClient, report: JsObserveErrorReport ->
        client.client.reportError(report.toReport())
      }
      Function("reportWarning") { client: ObserveIntegrationClient, report: JsObserveWarningReport ->
        client.client.reportWarning(report.toReport())
      }
      Function("logEvent") { client: ObserveIntegrationClient, event: JsObserveEvent ->
        client.client.logEvent(event.toEvent())
      }
    }

    OnDestroy {
      mainHandler.removeCallbacksAndMessages(null)
      // The runtime is going away, so the teardowns in JavaScript cannot run.
      synchronized(lock) {
        registrations.values.forEach { it.client?.invalidate() }
        registrations.clear()
      }
    }
  }

  /**
   * Applies the config JSON of each enabled integration, by name. `ObserveModule` calls it on each
   * `configure`, on the JavaScript thread.
   */
  internal fun apply(configs: Map<String, String>) {
    synchronized(lock) {
      this.configs = configs
      updateAll()
    }
    mainHandler.removeCallbacksAndMessages(null)
    mainHandler.postDelayed(::warnAboutMissingIntegrations, MISSING_INTEGRATION_WARNING_DELAY_MS)
  }

  /**
   * Records an integration that a library registers with `Observe.registerIntegration`, so the
   * warning about a missing integration skips it. `ObserveModule` calls it.
   */
  internal fun markRegistered(name: String) {
    synchronized(lock) {
      observeRegisteredIntegrations.add(name)
    }
  }

  /**
   * Applies the config again after `Observe.setConsent`. It runs on the JavaScript thread, so the
   * setups and the teardowns stay in order with the ones from `configure` and `register`.
   */
  internal fun consentDidChange() {
    appContext.executeOnJavaScriptThread {
      synchronized(lock) {
        updateAll()
      }
    }
  }

  private fun updateAll() {
    for (name in registrations.keys.sorted()) {
      update(name)
    }
  }

  private fun update(name: String) {
    val registration = registrations[name] ?: return
    val configs = configs ?: return
    val configJson = if (host.isConsentGranted) {
      configs[name]
    } else {
      null
    }
    if (registration.configJson == configJson) {
      return
    }
    stop(registration)
    if (configJson != null) {
      val client = host.makeClient(name, IntegrationHost.parseConfig(configJson))
      registration.configJson = configJson
      registration.client = client
      registration.apply(configJson, ObserveIntegrationClient(client), converterContext = appContext)
    }
  }

  private fun stop(registration: Registration) {
    if (registration.configJson == null) {
      return
    }
    val client = registration.client
    registration.configJson = null
    registration.client = null
    registration.apply(null, null, converterContext = appContext)
    client?.invalidate()
  }

  /** The enabled integrations that nothing registered. */
  internal fun missingIntegrations(): Set<String> = synchronized(lock) {
    val names = configs?.keys ?: emptySet()
    (names - BUILT_IN_JAVASCRIPT_INTEGRATIONS - observeRegisteredIntegrations)
      .filterTo(mutableSetOf()) { !registrations.containsKey(it) && !host.isRegistered(it) }
  }

  private fun warnAboutMissingIntegrations() {
    val missingNames = synchronized(lock) {
      (missingIntegrations() - warnedIntegrations).also { warnedIntegrations.addAll(it) }
    }
    for (name in missingNames.sorted()) {
      appContext.jsLogger?.warn(
        "[expo-observe] `integrations: { '$name': ... }` was set, but no integration named '$name' was " +
          "registered. Install the `$name` package and import it in your app, or remove the key from " +
          "`Observe.configure`."
      )
    }
  }

  companion object {
    /**
     * The newest version of the contract with `registerObserveIntegration`. Increase it for each
     * change to the contract.
     */
    const val API_VERSION = 1

    /**
     * The oldest contract version that this module still supports. expo-observe-interface starts an
     * integration when its own version is in the range from this version to [API_VERSION]. Increase
     * it only to drop the support for older expo-observe-interface versions.
     */
    const val MINIMUM_API_VERSION = 1

    /** The integrations that expo-observe runs in JavaScript without a registration. */
    val BUILT_IN_JAVASCRIPT_INTEGRATIONS = setOf(
      // Earlier versions of expo-image start their integration from the `configure` event, without a
      // registration.
      "expo-image",
      "expo-router",
      "react-native-reanimated",
      "react-navigation"
    )

    /**
     * A library can register its integration after `configure`, for example when a screen that
     * imports it loads, so the warning about a missing integration waits this long.
     */
    const val MISSING_INTEGRATION_WARNING_DELAY_MS = 5_000L
  }
}

private class ObserveIntegrationClientConstructorUnavailableException : CodedException(
  "ObserveIntegrationClient objects can't be constructed directly. expo-observe passes one to the " +
    "setup of each integration that registerObserveIntegration registers."
)
