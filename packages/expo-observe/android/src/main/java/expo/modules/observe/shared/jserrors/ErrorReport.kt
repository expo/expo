package expo.modules.observe.shared.jserrors

import expo.modules.observe.shared.logevents.Severity
import expo.modules.observe.shared.logevents.sanitizeLogEventAttributes
import expo.modules.observe.shared.storage.LogRecord
import expo.modules.observe.shared.utils.JsonAny
import expo.modules.observe.shared.utils.TimeUtils

internal const val JS_EXCEPTION_LOG_NAME = "js.exception"

/** The OTel exception keys the SDK sets on every `js.exception` event. Caller attributes can't use them. */
internal val EXCEPTION_ATTRIBUTE_KEYS = setOf("exception.type", "exception.message", "exception.stacktrace")

/**
 * An unhandled JavaScript error forwarded from the JS-side `global.ErrorUtils` handler. Recorded as
 * a `js.exception` log event following OpenTelemetry's exception conventions.
 */
internal data class ErrorReport(
  val source: ErrorSource = ErrorSource.GLOBAL,
  val type: String? = null,
  val message: String = "",
  val stacktrace: String? = null,
  val componentStack: String? = null,
  val isFatal: Boolean = false,
  val attributes: Map<String, Any?>? = null
) {
  /** Builds the `js.exception` log event for the live path. */
  fun toLogRecord(sessionId: String): LogRecord =
    makeExceptionLogRecord(
      sessionId = sessionId,
      source = source.rawValue,
      type = type,
      message = message,
      stacktrace = stacktrace,
      componentStack = componentStack,
      isFatal = isFatal,
      callerAttributes = attributes
    )

  /**
   * Snapshots this report for durable on-disk storage, capturing the session it belongs to and the
   * time it happened, both resolved now since by drain time the main session has rotated.
   *
   * Only fatal errors are persisted, and those come from the global handler, which has no React
   * component stack, so `componentStack` isn't carried through this path.
   */
  fun toPendingError(sessionId: String): PendingErrorStore.PendingError =
    PendingErrorStore.PendingError(
      source = source.rawValue,
      type = type,
      message = message,
      stacktrace = stacktrace,
      sessionId = sessionId,
      timestamp = TimeUtils.getCurrentTimestampInISOFormat()
    )
}

/** How the error was captured. A closed set so the `expo.error.source` attribute stays consistent. */
internal enum class ErrorSource(val rawValue: String) {
  GLOBAL("global"),
  ERROR_BOUNDARY("errorBoundary"),
  REPORTED_BY_USER("reportedByUser"),
  INTEGRATION("integration")
}

/**
 * Builds the `js.exception` log event for an error ingested from disk on the next launch, using the
 * timestamp captured when it was written. `sessionId` is the session the error is attributed to.
 */
internal fun PendingErrorStore.PendingError.toLogRecord(sessionId: String): LogRecord =
  makeExceptionLogRecord(
    sessionId = sessionId,
    source = source,
    type = type,
    message = message,
    stacktrace = stacktrace,
    componentStack = null,
    isFatal = isFatal ?: true,
    code = code,
    integration = integration,
    timestamp = timestamp
  )

/**
 * Builds a `js.exception` log event following OpenTelemetry's exception-in-logs convention. The error
 * rides as `exception.*` attributes, while `expo.error.*` carries the bits OTel has no field for (the
 * capture source and whether the error was fatal). Fatal errors log at `fatal` severity, the rest at
 * `error`. Shared by the live and ingested-fatal paths so both events keep the same shape.
 *
 * Absent `type`/`stacktrace` are kept as explicit `null` rather than omitted, so every `js.exception`
 * event carries the same attribute keys. The React component stack only exists for error-boundary
 * captures, so `expo.error.component_stack` is omitted entirely when absent rather than logged as
 * `null` on every event. The same applies to `expo.error.code` and `expo.integration.name`.
 */
internal fun makeExceptionLogRecord(
  sessionId: String,
  source: String,
  type: String?,
  message: String,
  stacktrace: String?,
  componentStack: String?,
  isFatal: Boolean,
  callerAttributes: Map<String, Any?>? = null,
  code: String? = null,
  integration: String? = null,
  timestamp: String = TimeUtils.getCurrentTimestampInISOFormat()
): LogRecord {
  val sanitized = sanitizeLogEventAttributes(
    callerAttributes,
    source = "reportError",
    extraReservedKeys = EXCEPTION_ATTRIBUTE_KEYS
  )
  val attributes = buildMap {
    putAll(sanitized.attributes.orEmpty())
    put("expo.error.source", source)
    put("expo.error.is_fatal", isFatal)
    put("exception.type", type)
    put("exception.message", message)
    put("exception.stacktrace", stacktrace)
    if (componentStack != null) {
      put("expo.error.component_stack", componentStack)
    }
    if (code != null) {
      put("expo.error.code", code)
    }
    if (integration != null) {
      put(INTEGRATION_NAME_ATTRIBUTE_KEY, integration)
    }
  }
  return LogRecord(
    sessionId = sessionId,
    timestamp = timestamp,
    name = JS_EXCEPTION_LOG_NAME,
    severity = (
      if (isFatal) {
        Severity.FATAL
      } else {
        Severity.ERROR
      }
      ).rawValue,
    attributes = JsonAny.encodeMapToJsonString(attributes),
    droppedAttributesCount = sanitized.droppedCount
  )
}
