package expo.modules.observeinterface

/**
 * An integration that reports what a library logs to Expo Observe. Register it with
 * [ObserveIntegrationRegistry]. When `Observe.configure` enables the integration, expo-observe calls
 * [setup]. When a later `configure` changes the config of the integration or turns it off,
 * expo-observe calls the teardown.
 *
 * A function added later comes with a default implementation, so existing integrations still compile.
 */
interface ObserveIntegration {
  /** The key of the integration in `Observe.configure({ integrations })`. Use the npm package name of the library. */
  val name: String

  /**
   * Starts the integration. [config] is the object under the integration key, or an empty map for
   * `true`. [observe] reports for this integration only, and stops working after the returned
   * teardown runs. Returns a function that stops the integration, or `null` when there is nothing
   * to stop.
   *
   * The setup and the teardown can run on any thread: at launch, in `configure`, or on a
   * background thread after `Observe.setConsent`. They must not block. An exception that the setup throws is logged, and the
   * integration reports nothing until its config changes.
   */
  fun setup(config: Map<String, Any?>, observe: ObserveClient): (() -> Unit)?
}

/**
 * Reports for one integration. All functions can be called from any thread. They do nothing after
 * the integration is torn down. The report functions return whether the report was recorded.
 *
 * A report whose `code` is in the `ignoredCodes` option of the integration config is not recorded.
 * Nothing is recorded while the user has not granted consent to Observe. The client does not limit
 * how often an integration reports.
 *
 * expo-observe implements this interface. Implement it in a library only for a test double. A
 * function added later comes with a default implementation, so a test double still compiles.
 */
interface ObserveClient {
  /** Records an error. */
  fun reportError(report: ObserveErrorReport): Boolean

  /** Records a warning as a log event at the warning level. */
  fun reportWarning(report: ObserveWarningReport): Boolean

  /** Records a log event. */
  fun logEvent(event: ObserveEvent): Boolean
}

data class ObserveErrorReport(
  /** The error type, for example `my-library.error`. Observe groups errors by type and message. */
  val type: String,
  val message: String,
  val stacktrace: String? = null,
  /** A stable code of the error, recorded as the `expo.error.code` attribute. */
  val code: String? = null,
  /**
   * Whether the error is written to disk before `reportError` returns, and recorded on the next
   * launch. Use it for an error that is reported just before the process can end.
   */
  val persistImmediately: Boolean = false
)

data class ObserveWarningReport(
  /** The event name, for example `my-library.warning`. */
  val name: String,
  /** The name that the dashboard shows for the event. */
  val displayName: String? = null,
  /** Recorded as the body of the event and as the `message` attribute. */
  val message: String,
  /** A stable code of the warning, recorded as the `code` attribute. */
  val code: String? = null,
  val attributes: Map<String, ObserveAttributeValue> = emptyMap()
)

data class ObserveEvent(
  /** The event name. Names that start with `expo.` are reserved. */
  val name: String,
  /** The name that the dashboard shows for the event. */
  val displayName: String? = null,
  val body: String? = null,
  val attributes: Map<String, ObserveAttributeValue> = emptyMap(),
  val severity: ObserveSeverity = ObserveSeverity.INFO
)

/** A value of an attribute that an integration attaches to a report. */
sealed interface ObserveAttributeValue {
  val value: Any

  data class StringValue(override val value: String) : ObserveAttributeValue

  data class NumberValue(override val value: Double) : ObserveAttributeValue

  data class BooleanValue(override val value: Boolean) : ObserveAttributeValue
}

enum class ObserveSeverity(val rawValue: String) {
  TRACE("trace"),
  DEBUG("debug"),
  INFO("info"),
  WARN("warn"),
  ERROR("error"),
  FATAL("fatal")
}
