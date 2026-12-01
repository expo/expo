package expo.modules.observe.shared.crashreporting

import android.util.Log
import expo.modules.observe.shared.AppMetadata
import expo.modules.observe.shared.TAG
import expo.modules.observe.shared.storage.SessionManager

/**
 * Attributes a crash report to a session and persists it. Failures are logged and
 * swallowed so a bad report can't crash the next launch.
 *
 * `sessionId` is the session that a JVM crash file names, or null. `pid` is the process that died.
 */
internal suspend fun attributeAndStoreCrashReport(
  sessionManager: SessionManager,
  sessionId: String?,
  pid: Int,
  report: CrashReport,
  logDetails: CrashLogDetails = CrashLogDetails(),
  metadata: AppMetadata? = null
) {
  runCatching {
    if (report.isBackgroundLowMemoryKill) {
      sessionManager.getSessionIdForProcess(pid, aliveAt = report.timestampBegin)?.let {
        sessionManager.addLogs(listOf(report.toLowMemoryKillLogRecord(it)), it)
      }
      return@runCatching
    }
    val payload = report.encodeToJsonString()
    if (sessionId != null && sessionManager.getSessionRow(sessionId) != null) {
      sessionManager.storeCrashReportIfNew(sessionId, payload, report.toLogRecord(sessionId, logDetails))
    } else {
      // Like iOS, a crash of a process with no stored session gets a new session for that process.
      sessionManager.storeCrashReportForProcess(sessionId, pid, report.timestampBegin, metadata, payload) {
        report.toLogRecord(it, logDetails)
      }
    }
  }.onFailure {
    Log.e(TAG, "Failed to persist a crash report", it)
  }
}
