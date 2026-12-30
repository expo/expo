package expo.modules.observe.shared.storage

import android.content.Context
import android.os.Process
import androidx.room.withTransaction
import expo.modules.observe.shared.AppMetadata
import expo.modules.observe.shared.AppMetricsPreferences
import expo.modules.observe.shared.GlobalAttributes
import expo.modules.observe.shared.ObserveConsent
import expo.modules.observe.shared.SQLITE_MAX_BIND_VARIABLES
import expo.modules.observe.shared.utils.JsonAny
import expo.modules.observe.shared.utils.TimeUtils
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import java.util.UUID

internal class SessionManager(
  private val context: Context,
  private val injectedDatabase: MetricsDatabase? = null
) {
  // Every database access goes through this. While consent is not granted, it is null and the
  // database is never opened, so writes do nothing and reads are empty.
  private val database: MetricsDatabase?
    get() = if (ObserveConsent.isGranted) {
      injectedDatabase ?: MetricsDatabase.getDatabase(context)
    } else {
      null
    }

  fun createSessionId(): String = UUID.randomUUID().toString()

  suspend fun startSessionWithIdAt(
    sessionId: String,
    timestamp: String,
    metadata: AppMetadata? = null,
    environment: String? = null,
    processId: Int = Process.myPid()
  ) {
    val database = database ?: return
    val resolvedEnvironment = environment ?: AppMetricsPreferences.getEnvironment(context)
    val session = Session(
      id = sessionId,
      startTimestamp = timestamp,
      isActive = true,
      environment = resolvedEnvironment,
      appName = metadata?.appName,
      appIdentifier = metadata?.appIdentifier,
      appVersion = metadata?.appVersion,
      appBuildNumber = metadata?.appBuildNumber,
      appUpdateId = metadata?.appUpdatesInfo?.updateId,
      appUpdateRuntimeVersion = metadata?.appUpdatesInfo?.runtimeVersion,
      appUpdateRequestHeaders = metadata?.appUpdatesInfo?.requestHeaders?.let {
        Json.encodeToString(MapSerializer(String.serializer(), String.serializer()), it)
      },
      appEasBuildId = metadata?.appEasBuildId,
      deviceOs = metadata?.deviceOs,
      deviceOsVersion = metadata?.deviceOsVersion,
      deviceModel = metadata?.deviceModel,
      deviceName = metadata?.deviceName,
      expoSdkVersion = metadata?.expoSdkVersion,
      reactNativeVersion = metadata?.reactNativeVersion,
      clientVersion = metadata?.clientVersion,
      languageTag = metadata?.languageTag,
      processId = processId
    )
    database.sessionDao().insert(session)
  }

  suspend fun stopSession(sessionId: String) {
    database?.sessionDao()?.stopSessionAt(
      sessionId,
      endTimestamp = TimeUtils.getCurrentTimestampInISOFormat()
    )
  }

  suspend fun addMetrics(
    metrics: List<Metric>,
    sessionId: String
  ) {
    val metricsWithSession = metrics.map { metric ->
      metric.copy(
        sessionId = sessionId,
        params = mergeGlobalAttributesIntoJsonString(metric.params)
      )
    }
    database?.metricDao()?.insertAll(metricsWithSession)
  }

  /**
   * Inactive sessions with their metrics, logs, and crash report attached, most
   * recent first. The crash report joins via the `sessionId` foreign key, so only
   * attributed reports map back; orphans (null sessionId) are excluded.
   */
  suspend fun getInactiveSessions(): List<SessionWithChildren> =
    database?.sessionDao()?.getInactive() ?: emptyList()

  /**
   * Persists a crash report. A non-null `sessionId` attributes the report to an
   * existing session (the FK requires the row to exist) and replaces any previous
   * report for it — only one crash per session is meaningful. A null `sessionId`
   * stores an orphan — see `CrashReportEntity`.
   */
  suspend fun setCrashReport(
    sessionId: String?,
    payload: String,
    createdAt: String = TimeUtils.getCurrentTimestampInISOFormat()
  ) {
    database?.crashReportDao()?.upsert(
      CrashReportEntity(sessionId = sessionId, payload = payload, createdAt = createdAt)
    )
  }

  /**
   * Stores a crash report and its log under the session of the crashed process: the session that
   * `sessionId` names, else the session of process `processId` that was alive at `crashTimestamp`
   * and is not `currentSessionId`.
   * When that session is not stored, first creates it as an ended session. Neither the JVM crash
   * file nor the OS exit record identifies the crashed build or update, so those fields stay empty.
   * A repeated file with an embedded session ID is ignored. A second report matched by PID is stored as an orphan.
   */
  suspend fun storeCrashReportForProcess(
    sessionId: String?,
    currentSessionId: String?,
    processId: Int,
    crashTimestamp: String,
    metadata: AppMetadata?,
    payload: String,
    log: (sessionId: String) -> LogRecord
  ) {
    val database = database ?: return
    // One transaction, so a failed write leaves no session without its crash report.
    database.withTransaction {
      val sessionDao = database.sessionDao()
      // A session that `sessionId` names is from the crashed process. A session found by the pid can be
      // from an earlier process with the same pid.
      val targetId = sessionId ?: sessionDao.getSessionIdForProcess(processId, crashTimestamp, currentSessionId) ?: createSessionId()
      if (sessionDao.getById(targetId) == null) {
        createNewSessionForCrashReport(sessionDao, targetId, processId, crashTimestamp, metadata)
      }
      val reportsDao = database.crashReportDao()
      val reportSessionId = when {
        // The session has no report yet, so the report goes to it.
        reportsDao.getBySessionId(targetId) == null -> targetId
        // Matched by pid only. The existing report can be from the same death, so store an orphan instead of overwriting it.
        sessionId == null -> null
        // The file names a session that already has a report, so this file was processed before.
        else -> return@withTransaction
      }
      reportsDao.upsert(
        CrashReportEntity(sessionId = reportSessionId, payload = payload, createdAt = TimeUtils.getCurrentTimestampInISOFormat())
      )
      if (reportSessionId != null) {
        database.logDao().insertAll(logsWithSession(listOf(log(reportSessionId)), reportSessionId))
      }
    }
  }

  /**
   * Adds a log to the session of a process that ended before its session was known, such as an
   * error that an integration wrote to disk before the main session started. The session is the one
   * of process `processId` that was alive at `timestamp`, else the first one of that process that
   * started after `timestamp`, such as its main session or crash session. It is created when the
   * process has none.
   */
  suspend fun addLogForProcess(
    processId: Int,
    timestamp: String,
    currentSessionId: String?,
    metadata: AppMetadata?,
    log: (sessionId: String) -> LogRecord
  ) {
    val database = database ?: return
    database.withTransaction {
      val sessionDao = database.sessionDao()
      val targetId = sessionDao.getSessionIdForProcess(processId, timestamp, currentSessionId)
        ?: sessionDao.getFirstSessionIdForProcessAfter(processId, timestamp, currentSessionId)
        ?: createSessionId().also { createNewSessionForCrashReport(sessionDao, it, processId, timestamp, metadata) }
      database.logDao().insertAll(logsWithSession(listOf(log(targetId)), targetId))
    }
  }

  private suspend fun createNewSessionForCrashReport(
    sessionDao: SessionDao,
    sessionId: String,
    processId: Int,
    crashTimestamp: String,
    metadata: AppMetadata?
  ) {
    sessionDao.insert(
      Session(
        id = sessionId,
        startTimestamp = crashTimestamp,
        endTimestamp = crashTimestamp,
        isActive = false,
        environment = AppMetricsPreferences.getEnvironment(context),
        appName = metadata?.appName,
        appIdentifier = metadata?.appIdentifier,
        deviceOs = metadata?.deviceOs,
        deviceOsVersion = metadata?.deviceOsVersion,
        deviceModel = metadata?.deviceModel,
        deviceName = metadata?.deviceName,
        clientVersion = metadata?.clientVersion,
        languageTag = metadata?.languageTag,
        processId = processId
      )
    )
  }

  suspend fun getCrashReport(sessionId: String): String? =
    database?.crashReportDao()?.getBySessionId(sessionId)?.payload

  /**
   * Every stored crash report, newest first — both reports attributed to a
   * session and orphans (startup crashes before the session existed, or native
   * crashes that couldn't be attributed). Returns the entities so callers can
   * read each report's `sessionId` (null for an orphan) alongside its payload.
   */
  suspend fun getAllCrashReports(): List<CrashReportEntity> =
    database?.crashReportDao()?.getAll() ?: emptyList()

  suspend fun getSessionById(id: String): SessionWithMetrics? = database?.sessionDao()?.getSessionWithMetricsBySessionId(id)

  suspend fun getSessionRow(id: String): Session? = database?.sessionDao()?.getById(id)

  /**
   * The newest session of process `processId` that was alive at `aliveAt`, or `null` when that
   * process never stored a session. Never returns `currentSessionId`.
   */
  suspend fun getSessionIdForProcess(processId: Int, aliveAt: String, currentSessionId: String? = null): String? =
    database?.sessionDao()?.getSessionIdForProcess(processId, aliveAt, currentSessionId)

  suspend fun getMetricsForSession(sessionId: String): List<Metric> =
    database?.metricDao()?.getMetricsForSession(sessionId) ?: emptyList()

  suspend fun getMetrics(afterId: Long, limit: Int): List<Metric> =
    database?.metricDao()?.getAfterId(afterId, limit) ?: emptyList()

  suspend fun getMaxMetricId(): Long? = database?.metricDao()?.getMaxId()

  suspend fun getSpansForSession(sessionId: String): List<Span> =
    database?.spanDao()?.getSpansForSession(sessionId) ?: emptyList()

  suspend fun getSpans(afterId: Long, limit: Int): List<Span> =
    database?.spanDao()?.getSpans(afterId, limit) ?: emptyList()

  suspend fun getMaxSpanId(): Long? = database?.spanDao()?.getMaxId()

  suspend fun deleteSpansUpTo(rowId: Long) {
    database?.spanDao()?.deleteUpTo(rowId)
  }

  suspend fun getLogsForSession(sessionId: String): List<LogRecord> =
    database?.logDao()?.getLogsForSession(sessionId) ?: emptyList()

  suspend fun getLogs(afterId: Long, limit: Int): List<LogRecord> =
    database?.logDao()?.getAfterId(afterId, limit) ?: emptyList()

  suspend fun getMaxLogId(): Long? = database?.logDao()?.getMaxId()

  suspend fun clearAllData() {
    val database = database ?: return
    database.sessionDao().deleteAll()
    // Deleting the sessions cascades to their attributed reports, but orphan
    // reports (null sessionId) don't cascade, so wipe the table explicitly too.
    database.crashReportDao().deleteAll()
  }

  suspend fun deactivateAllSessionsBefore(timestamp: String) {
    database?.sessionDao()?.deactivateAllSessionsBefore(timestamp)
  }

  /**
   * Prunes inactive sessions whose `startTimestamp` is older than the retention
   * window. Their metrics and attributed crash reports are removed via the
   * foreign-key cascade; orphan reports (null sessionId) have no session to
   * cascade from and are aged out separately by `createdAt`.
   */
  suspend fun cleanupOldSessions() {
    val database = database ?: return
    val cutoffTimestamp = TimeUtils.getTimestampInISOFormatFromPast(MetricsConstants.SECONDS_TO_REMOVE_OLD_METRICS)
    database.crashReportDao().deleteOrphansOlderThan(cutoffTimestamp)
    database.sessionDao().deleteSessionsOlderThan(cutoffTimestamp)
  }

  suspend fun addLogs(
    logs: List<LogRecord>,
    sessionId: String
  ) {
    database?.logDao()?.insertAll(logsWithSession(logs, sessionId))
  }

  private fun logsWithSession(logs: List<LogRecord>, sessionId: String): List<LogRecord> =
    logs.map { log ->
      log.copy(
        sessionId = sessionId,
        attributes = mergeGlobalAttributesIntoJsonString(log.attributes)
      )
    }

  suspend fun cleanupOldLogs() {
    val cutoffTimestamp = TimeUtils.getTimestampInISOFormatFromPast(MetricsConstants.SECONDS_TO_REMOVE_OLD_METRICS)
    database?.logDao()?.deleteLogsOlderThan(cutoffTimestamp)
  }

  suspend fun updateEnvironmentForActiveSessions(environment: String) {
    database?.sessionDao()?.updateEnvironmentForActiveSessions(environment)
  }

  suspend fun getSessions(sessionIds: Collection<String>): List<Session> =
    sessionIds.chunked(SQLITE_MAX_BIND_VARIABLES).flatMap { database?.sessionDao()?.getByIds(it) ?: emptyList() }

  /**
   * Decodes a JSON-encoded `params` / `attributes` column, folds the current
   * `GlobalAttributes` snapshot into it, and re-encodes. Returns the original
   * string when there's nothing to merge in — empty globals, or a non-null
   * input that couldn't be parsed as a JSON object (we preserve whatever the
   * caller wrote rather than silently replacing it).
   */
  private fun mergeGlobalAttributesIntoJsonString(json: String?): String? {
    val existing = json?.let { JsonAny.decodeJsonStringToMap(it) }
    if (json != null && existing == null) {
      return json
    }
    val merged = GlobalAttributes.mergeWith(existing) ?: return json
    return JsonAny.encodeMapToJsonString(merged)
  }
}
