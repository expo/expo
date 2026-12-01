package expo.modules.observe.shared.crashreporting

import android.util.Log
import expo.modules.observe.shared.TAG
import expo.modules.observe.shared.storage.SessionManager

/**
 * Attributes a crash report to a session and persists it. Failures are logged and
 * swallowed so a bad report can't crash the next launch.
 */
internal suspend fun attributeAndStoreCrashReport(
  sessionManager: SessionManager,
  currentSessionId: String?,
  sessionId: String?,
  origin: CrashOrigin,
  report: CrashReport,
  logDetails: CrashLogDetails = CrashLogDetails()
) {
  runCatching {
    // A null target stores the report as an orphan.
    val target: String? = when {
      // JVM file with a real session id → stored under that id.
      sessionId != null -> sessionId.takeIf { sessionManager.getSessionRow(it) != null }
      // Native crash (exit record) → attributed to the last main session that
      // started before the death, unless that session already has a crash report,
      // in which case it's stored as an orphan so the existing report isn't overwritten.
      origin == CrashOrigin.EXIT_RECORD ->
        sessionManager.getPreviousMainSessionId(currentSessionId, startedAtOrBefore = report.timestampBegin)
          ?.takeIf { sessionManager.getCrashReport(it) == null }
      // id-less JVM file (a crash before the main session existed) → orphan.
      else -> null
    }
    val payload = report.encodeToJsonString()
    if (target != null) {
      sessionManager.storeCrashReportIfNew(target, payload, report.toLogRecord(target, logDetails))
    } else {
      sessionManager.setCrashReport(null, payload)
    }
  }.onFailure {
    Log.e(TAG, "Failed to persist a crash report", it)
  }
}
