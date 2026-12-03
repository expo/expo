package expo.modules.observe.shared.logevents

import expo.modules.observe.shared.storage.LogRecord
import expo.modules.observe.shared.utils.JsonAny
import expo.modules.observe.shared.utils.TimeUtils

internal const val LONG_TASK_LOG_NAME = "js.long_task"

/** A task that blocked the JavaScript thread for `durationMs`, reported by the JS long task observer. */
internal fun longTaskLogRecord(sessionId: String, durationMs: Double): LogRecord =
  LogRecord(
    sessionId = sessionId,
    timestamp = TimeUtils.getCurrentTimestampInISOFormat(),
    name = LONG_TASK_LOG_NAME,
    severity = Severity.WARN.rawValue,
    attributes = JsonAny.encodeMapToJsonString(mapOf("expo.long_task.duration_ms" to durationMs))
  )
