package expo.modules.observe.integrations

import expo.modules.observe.shared.ObserveConsent
import expo.modules.observe.shared.jserrors.IntegrationReports
import expo.modules.observe.shared.logevents.Severity
import expo.modules.observeinterface.ObserveClient
import expo.modules.observeinterface.ObserveErrorReport
import expo.modules.observeinterface.ObserveEvent
import expo.modules.observeinterface.ObserveWarningReport

/** Records what integration clients report. Tests replace it. */
internal interface IntegrationRecorder {
  /** Whether the user granted consent to Observe. Without consent, nothing is stored or sent. */
  val isConsentGranted: Boolean

  fun reportError(report: ObserveErrorReport, integration: String)

  /** Returns `false` when the event is not valid. Then nothing is recorded. */
  fun logEvent(
    name: String,
    displayName: String?,
    body: String?,
    attributes: Map<String, Any?>,
    severity: Severity,
    integration: String
  ): Boolean
}

internal object AppMetricsIntegrationRecorder : IntegrationRecorder {
  override val isConsentGranted: Boolean
    get() = ObserveConsent.isGranted

  override fun reportError(report: ObserveErrorReport, integration: String) {
    IntegrationReports.reportIntegrationError(
      integration = integration,
      type = report.type,
      message = report.message,
      stacktrace = report.stacktrace,
      code = report.code,
      persistImmediately = report.persistImmediately
    )
  }

  override fun logEvent(
    name: String,
    displayName: String?,
    body: String?,
    attributes: Map<String, Any?>,
    severity: Severity,
    integration: String
  ): Boolean =
    IntegrationReports.logIntegrationEvent(
      integration = integration,
      name = name,
      displayName = displayName,
      body = body,
      attributes = attributes,
      severity = severity
    )
}

/**
 * The client of one setup of an integration. All integrations report through this class, so they
 * share the same rules: consent, the `ignoredCodes` option, and no reports after teardown.
 */
internal class IntegrationClient(
  val integration: String,
  config: Map<String, Any?>,
  private val recorder: IntegrationRecorder
) : ObserveClient {
  private val ignoredCodes: Set<String> =
    (config["ignoredCodes"] as? List<*>)?.filterIsInstance<String>()?.toSet() ?: emptySet()

  /** Held while a report is recorded, so no report is recorded after [invalidate] returns. */
  private val lock = Any()
  private var isValid = true

  /** Stops the client. Every function does nothing after this returns. */
  fun invalidate() {
    synchronized(lock) {
      isValid = false
    }
  }

  override fun reportError(report: ObserveErrorReport): Boolean {
    synchronized(lock) {
      if (!canReport(report.code)) {
        return false
      }
      recorder.reportError(report, integration)
      return true
    }
  }

  override fun reportWarning(report: ObserveWarningReport): Boolean {
    synchronized(lock) {
      if (!canReport(report.code)) {
        return false
      }
      val attributes = report.attributes.mapValues { it.value.value }.toMutableMap<String, Any?>()
      // `eas observe:events` and `observe:session` show attributes but not the body, so the message
      // is copied here to stay queryable.
      attributes["message"] = report.message.take(MAX_MESSAGE_ATTRIBUTE_LENGTH)
      report.code?.let { attributes["code"] = it }
      return recorder.logEvent(
        name = report.name,
        displayName = report.displayName,
        body = report.message,
        attributes = attributes,
        severity = Severity.WARN,
        integration = integration
      )
    }
  }

  override fun logEvent(event: ObserveEvent): Boolean {
    synchronized(lock) {
      if (!canReport(code = null)) {
        return false
      }
      return recorder.logEvent(
        name = event.name,
        displayName = event.displayName,
        body = event.body,
        attributes = event.attributes.mapValues { it.value.value },
        severity = Severity.valueOf(event.severity.name),
        integration = integration
      )
    }
  }

  private fun canReport(code: String?): Boolean =
    isValid && recorder.isConsentGranted && (code == null || code !in ignoredCodes)

  companion object {
    /**
     * The `message` attribute of a warning has at most this many characters, because attributes
     * are sent with every dispatch.
     */
    const val MAX_MESSAGE_ATTRIBUTE_LENGTH = 500
  }
}
