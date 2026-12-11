package expo.modules.observe.integrations

import expo.modules.observe.shared.logevents.Severity
import expo.modules.observeinterface.ObserveClient
import expo.modules.observeinterface.ObserveErrorReport
import expo.modules.observeinterface.ObserveEvent
import expo.modules.observeinterface.ObserveIntegration
import expo.modules.observeinterface.ObserveWarningReport

internal data class RecordedEvent(
  val name: String,
  val displayName: String?,
  val body: String?,
  val attributes: Map<String, Any?>,
  val severity: Severity,
  val integration: String
)

internal class RecordingRecorder(override var isConsentGranted: Boolean = true) : IntegrationRecorder {
  val errors = mutableListOf<Pair<ObserveErrorReport, String>>()
  val events = mutableListOf<RecordedEvent>()

  override fun reportError(report: ObserveErrorReport, integration: String) {
    errors.add(report to integration)
  }

  override fun logEvent(
    name: String,
    displayName: String?,
    body: String?,
    attributes: Map<String, Any?>,
    severity: Severity,
    integration: String
  ): Boolean {
    events.add(RecordedEvent(name, displayName, body, attributes, severity, integration))
    return true
  }
}

internal class TestIntegration(
  override val name: String,
  private val setupError: Exception? = null
) : ObserveIntegration {
  val configs = mutableListOf<Map<String, Any?>>()
  val clients = mutableListOf<ObserveClient>()
  var teardownCount = 0

  override fun setup(config: Map<String, Any?>, observe: ObserveClient): (() -> Unit)? {
    configs.add(config)
    clients.add(observe)
    setupError?.let { throw it }
    return { teardownCount += 1 }
  }
}

internal class RecordingClient : ObserveClient {
  val errors = mutableListOf<ObserveErrorReport>()
  val warnings = mutableListOf<ObserveWarningReport>()
  val events = mutableListOf<ObserveEvent>()

  override fun reportError(report: ObserveErrorReport): Boolean = errors.add(report)

  override fun reportWarning(report: ObserveWarningReport): Boolean = warnings.add(report)

  override fun logEvent(event: ObserveEvent): Boolean = events.add(event)
}
