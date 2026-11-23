package expo.modules.observe.integrations

import android.util.Log
import expo.modules.observe.shared.utils.JsonAny
import expo.modules.observeinterface.ObserveIntegration
import expo.modules.observeinterface.ObserveIntegrationHost
import expo.modules.observeinterface.ObserveIntegrationRegistry
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * Sets up the integrations that `Observe.configure` enables, and tears them down when a later
 * `configure` changes their config or turns them off. One host serves the whole process. At
 * launch, it applies the config that the last `configure` stored, in `Application.onCreate`, so the
 * integrations see what the libraries log from the start. While the user has not granted consent to
 * Observe, no integration runs.
 */
internal class IntegrationHost(private val recorder: IntegrationRecorder) : ObserveIntegrationHost {
  private class Registration(val integration: ObserveIntegration) {
    /** The config JSON of the current setup, or `null` when the integration is not set up. */
    var configJson: String? = null
    var client: IntegrationClient? = null
    var teardown: (() -> Unit)? = null
  }

  // Reentrant, because a setup or a teardown can call the host.
  private val lock = Any()

  /** The config JSON of each enabled integration, by name. `null` until the first [apply]. */
  private var configs: Map<String, String>? = null
  private val registrations = mutableMapOf<String, Registration>()

  /** Registers an integration, and sets it up when the current config enables it. */
  override fun register(integration: ObserveIntegration) {
    synchronized(lock) {
      val name = integration.name
      if (registrations.containsKey(name)) {
        Log.w(TAG, "[expo-observe] An integration named '$name' is already registered, so the new registration is ignored.")
        return
      }
      registrations[name] = Registration(integration)
      update(name)
    }
  }

  /** Whether a native integration with the name is registered. */
  fun isRegistered(name: String): Boolean =
    synchronized(lock) {
      registrations.containsKey(name)
    }

  /**
   * Returns a client for one setup of the integration with the name, for an integration that the
   * host does not run, such as a JavaScript integration.
   */
  fun makeClient(integration: String, config: Map<String, Any?>): IntegrationClient =
    IntegrationClient(integration, config, recorder)

  /** Whether integrations can run. They cannot while the user has not granted consent to Observe. */
  val isConsentGranted: Boolean
    get() = recorder.isConsentGranted

  /**
   * Applies the config JSON of each enabled integration, by name. An integration that is not in
   * [configs] is torn down. An integration whose config JSON changed is torn down and set up again
   * with a new client.
   */
  fun apply(configs: Map<String, String>) {
    synchronized(lock) {
      this.configs = configs
      updateAll()
    }
  }

  /**
   * Applies the config again after `Observe.setConsent`. A revoke tears down every integration, and
   * a grant sets up the integrations that the config enables.
   */
  fun consentDidChange() {
    synchronized(lock) {
      updateAll()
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
    val configJson = if (isConsentGranted) {
      configs[name]
    } else {
      null
    }
    if (registration.configJson == configJson) {
      return
    }
    stop(registration)
    if (configJson != null) {
      start(registration, configJson)
    }
  }

  private fun start(registration: Registration, configJson: String) {
    val name = registration.integration.name
    val config = parseConfig(configJson)
    val client = makeClient(name, config)
    // Set before the setup, so a setup that throws is not retried until the config changes.
    registration.configJson = configJson
    try {
      registration.teardown = registration.integration.setup(config, client)
      registration.client = client
    } catch (e: Exception) {
      client.invalidate()
      Log.w(TAG, "[expo-observe] The '$name' integration failed to start, so it reports nothing until its config changes.", e)
    }
  }

  private fun stop(registration: Registration) {
    val teardown = registration.teardown
    val client = registration.client
    registration.configJson = null
    registration.teardown = null
    registration.client = null
    try {
      teardown?.invoke()
    } catch (e: Exception) {
      Log.w(TAG, "[expo-observe] The teardown of the '${registration.integration.name}' integration threw.", e)
    }
    client?.invalidate()
  }

  companion object {
    private const val TAG = "ExpoObserve"

    /** The host of the process. It runs the expo-updates integration and the integrations of other libraries. */
    val shared: IntegrationHost by lazy {
      IntegrationHost(AppMetricsIntegrationRecorder).also { host ->
        host.register(ExpoUpdatesIntegration())
        ObserveIntegrationRegistry.shared.setHost(host)
      }
    }

    fun parseConfig(json: String): Map<String, Any?> = JsonAny.decodeJsonStringToMap(json) ?: emptyMap()

    /**
     * Converts the `integrations` object of `Observe.configure` to the config JSON of each enabled
     * integration, by name. `true` enables an integration with an empty config, and an object
     * enables it with that object. Any other value, such as `false`, turns it off. The JSON has
     * sorted keys, so equal configs have equal JSON. Values that JSON cannot represent are left out.
     */
    fun configs(integrations: Map<String, Any?>?): Map<String, String> {
      val configs = mutableMapOf<String, String>()
      for ((name, value) in integrations ?: emptyMap()) {
        when {
          value is Map<*, *> -> configs[name] = (sortedJsonElement(value) ?: JsonObject(emptyMap())).toString()
          value == true -> configs[name] = "{}"
        }
      }
      return configs
    }

    /** Returns the value as JSON with sorted object keys, or `null` when JSON cannot represent it. */
    private fun sortedJsonElement(value: Any?): JsonElement? =
      when (value) {
        null -> JsonNull
        is String -> JsonPrimitive(value)
        is Boolean -> JsonPrimitive(value)
        is Number -> value.toDouble().takeIf { it.isFinite() }?.let { JsonPrimitive(value) }
        is Map<*, *> -> JsonObject(
          value.entries
            .mapNotNull { (key, item) -> (key as? String)?.let { k -> sortedJsonElement(item)?.let { k to it } } }
            .sortedBy { it.first }
            .toMap()
        )
        is Iterable<*> -> JsonArray(value.mapNotNull(::sortedJsonElement))
        is Array<*> -> JsonArray(value.mapNotNull(::sortedJsonElement))
        else -> null
      }
  }
}
