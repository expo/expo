package expo.modules.observe.shared.jserrors

import android.content.Context
import android.os.Process
import android.util.Log
import expo.modules.observe.shared.logevents.Severity
import expo.modules.observe.shared.logevents.sanitizeLogEventAttributes
import expo.modules.observe.shared.logevents.validateDisplayName
import expo.modules.observe.shared.logevents.validateEventBody
import expo.modules.observe.shared.logevents.validateEventName
import expo.modules.observe.shared.logevents.withDisplayNameAttribute
import expo.modules.observe.shared.storage.LogRecord
import expo.modules.observe.shared.utils.JsonAny
import expo.modules.observe.shared.utils.TimeUtils

/** Attribute key under which the SDK stores the name of the integration that recorded a log event or an error. */
internal const val INTEGRATION_NAME_ATTRIBUTE_KEY = "expo.integration.name"

/**
 * Records the errors and log events that integrations report from native code.
 *
 * Native integrations can start in `Application.onCreate`, before `AppMetricsModule` creates the
 * main session. Records made before then are kept in memory, and [attach] writes them to the
 * session. An error reported with `persistImmediately` is written to disk at once, also before the
 * session exists, and the next launch records it.
 */
internal object IntegrationReports {
  private const val TAG = "AppMetrics"

  /**
   * Records past this many, made while no session is attached, are dropped, so a library that
   * reports in a loop before the session starts cannot use up memory.
   */
  const val MAX_PENDING_RECORDS = 100

  private class Target(val sessionId: String, val write: (List<LogRecord>) -> Unit)

  private val lock = Any()
  private var applicationContext: Context? = null
  private var target: Target? = null
  private val pendingRecords = mutableListOf<LogRecord>()
  private var droppedRecordsCount = 0

  /** Sets the context that [reportIntegrationError] writes to disk with. `Application.onCreate` calls it. */
  fun initialize(context: Context) {
    synchronized(lock) {
      applicationContext = context.applicationContext
    }
  }

  /**
   * Sends later records to the session with [sessionId] through [write], and writes the records
   * made before. [write] must not block, because it is called with a lock held.
   */
  fun attach(sessionId: String, write: (List<LogRecord>) -> Unit) {
    synchronized(lock) {
      target = Target(sessionId, write)
      if (droppedRecordsCount > 0) {
        Log.w(TAG, "Dropped $droppedRecordsCount integration record(s) made before the main session started.")
        droppedRecordsCount = 0
      }
      if (pendingRecords.isNotEmpty()) {
        write(pendingRecords.toList())
        pendingRecords.clear()
      }
    }
  }

  /** Keeps later records in memory until the next [attach]. It does nothing when another session is attached. */
  fun detach(sessionId: String) {
    synchronized(lock) {
      if (target?.sessionId == sessionId) {
        target = null
      }
    }
  }

  /**
   * Records an error that an integration reports from native code, as a non-fatal `js.exception`
   * event with the `integration` source. The event has the `expo.integration.name` attribute, and
   * the `expo.error.code` attribute when [code] is set.
   *
   * When [persistImmediately] is `true`, the error is written to disk on the calling thread and
   * recorded on the next launch. Use it for an error that is reported just before the process can end.
   */
  fun reportIntegrationError(
    integration: String,
    type: String,
    message: String,
    stacktrace: String? = null,
    code: String? = null,
    persistImmediately: Boolean = false
  ) {
    if (persistImmediately) {
      val (context, sessionId) = synchronized(lock) { applicationContext to target?.sessionId }
      if (context == null) {
        Log.w(TAG, "An integration error was not written to disk, because `Application.onCreate` did not run.")
        return
      }
      PendingErrorStore.write(
        context,
        PendingErrorStore.PendingError(
          source = ErrorSource.INTEGRATION.rawValue,
          type = type,
          message = message,
          stacktrace = stacktrace,
          sessionId = sessionId,
          timestamp = TimeUtils.getCurrentTimestampInISOFormat(),
          isFatal = false,
          code = code,
          integration = integration,
          processId = Process.myPid()
        )
      )
      return
    }
    synchronized(lock) {
      record(
        makeExceptionLogRecord(
          sessionId = target?.sessionId.orEmpty(),
          source = ErrorSource.INTEGRATION.rawValue,
          type = type,
          message = message,
          stacktrace = stacktrace,
          componentStack = null,
          isFatal = false,
          code = code,
          integration = integration
        )
      )
    }
  }

  /**
   * Records a log event that an integration reports from native code. The name, display name, body
   * and attributes follow the rules of `logEvent` in JavaScript. The event also has the
   * `expo.integration.name` attribute.
   *
   * Returns `false` when the name is not valid. Then nothing is recorded.
   */
  fun logIntegrationEvent(
    integration: String,
    name: String,
    displayName: String? = null,
    body: String? = null,
    attributes: Map<String, Any?>? = null,
    severity: Severity = Severity.INFO
  ): Boolean {
    val record = integrationEventRecord(integration, name, displayName, body, attributes, severity) ?: return false
    synchronized(lock) {
      record(record.copy(sessionId = target?.sessionId.orEmpty()))
    }
    return true
  }

  /** Returns `null` when the name is not valid. `validateEventName` logs the reason. */
  internal fun integrationEventRecord(
    integration: String,
    name: String,
    displayName: String?,
    body: String?,
    attributes: Map<String, Any?>?,
    severity: Severity
  ): LogRecord? {
    val validatedName = validateEventName(name) ?: return null
    val source = "logIntegrationEvent"
    val sanitized = sanitizeLogEventAttributes(attributes, source = source)
    // Added after `sanitizeLogEventAttributes`, which drops keys in the reserved `expo.` namespace.
    val recordAttributes =
      (withDisplayNameAttribute(sanitized.attributes, validateDisplayName(displayName)) ?: emptyMap()) +
        (INTEGRATION_NAME_ATTRIBUTE_KEY to integration)
    return LogRecord(
      sessionId = "",
      timestamp = TimeUtils.getCurrentTimestampInISOFormat(),
      name = validatedName,
      body = validateEventBody(body, source = source),
      severity = severity.rawValue,
      attributes = JsonAny.encodeMapToJsonString(recordAttributes),
      droppedAttributesCount = sanitized.droppedCount
    )
  }

  /** Resets the state between tests. */
  internal fun reset() {
    synchronized(lock) {
      applicationContext = null
      target = null
      pendingRecords.clear()
      droppedRecordsCount = 0
    }
  }

  private fun record(record: LogRecord) {
    val target = target
    if (target != null) {
      target.write(listOf(record))
      return
    }
    if (pendingRecords.size >= MAX_PENDING_RECORDS) {
      droppedRecordsCount += 1
      return
    }
    pendingRecords.add(record)
  }
}
