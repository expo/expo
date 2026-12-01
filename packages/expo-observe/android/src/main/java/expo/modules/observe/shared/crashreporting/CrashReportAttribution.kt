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
  sessionId: String?,
  origin: CrashOrigin,
  report: CrashReport,
  logDetails: CrashLogDetails = CrashLogDetails()
) {
  runCatching {
    // A null target stores the report as an orphan.
    val target: String? = when (origin) {
      // JVM file with a real session id → stored under that id. An id-less file
      // (a crash before the main session existed) → orphan.
      CrashOrigin.JvmFile -> sessionId?.takeIf { sessionManager.getSessionRow(it) != null }
      // Exit record → the session of the dead process, unless that session already
      // has a crash report, in which case it's stored as an orphan so the existing
      // report isn't overwritten.
      is CrashOrigin.ExitRecord ->
        sessionManager.getSessionIdForProcess(origin.pid, startedAtOrBefore = report.timestampBegin)
          ?.takeIf { sessionManager.getCrashReport(it) == null }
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
