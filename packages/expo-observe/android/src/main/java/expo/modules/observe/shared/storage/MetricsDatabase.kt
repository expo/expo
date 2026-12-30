package expo.modules.observe.shared.storage

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Delete
import androidx.room.Embedded
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Relation
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import java.util.UUID
import kotlinx.serialization.Serializable

internal object MetricsConstants {
  const val SECONDS_TO_REMOVE_OLD_METRICS: Long = 7 * 24 * 60 * 60 // 7 days in seconds
}

@Database(
  entities = [Metric::class, LogRecord::class, Session::class, CrashReportEntity::class, Span::class],
  version = 19,
  exportSchema = false
)
internal abstract class MetricsDatabase : RoomDatabase() {
  abstract fun metricDao(): MetricDao

  abstract fun logDao(): LogDao

  abstract fun sessionDao(): SessionDao

  abstract fun crashReportDao(): CrashReportDao

  abstract fun spanDao(): SpanDao

  companion object {
    const val NAME = "app_metrics"

    @Volatile
    private var INSTANCE: MetricsDatabase? = null

    fun getDatabase(context: android.content.Context): MetricsDatabase =
      INSTANCE ?: synchronized(this) {
        val instance = Room
          .databaseBuilder(
            context.applicationContext,
            MetricsDatabase::class.java,
            NAME
          )
          // Version bumps drop the data instead of migrating: maintaining migrations costs more
          // than losing local telemetry that is dispatched frequently anyway.
          .fallbackToDestructiveMigration(false)
          .build()
        INSTANCE = instance
        instance
      }
  }
}

@Entity(
  tableName = "sessions"
)
@Serializable
internal data class Session(
  @PrimaryKey val id: String,
  val startTimestamp: String, // ISO 8601 date string
  val endTimestamp: String? = null, // ISO 8601 date string. `null` while the session is still active.
  val isActive: Boolean = true,
  // Environment
  val environment: String? = null,
  // App Info
  val appName: String? = null,
  val appIdentifier: String? = null,
  val appVersion: String? = null,
  val appBuildNumber: String? = null,
  val appUpdateId: String? = null,
  val appUpdateRuntimeVersion: String? = null,
  // JSON-encoded Map<String, String> of update request headers
  val appUpdateRequestHeaders: String? = null,
  val appEasBuildId: String? = null,
  // Device Info
  val deviceOs: String? = null,
  val deviceOsVersion: String? = null,
  val deviceModel: String? = null,
  val deviceName: String? = null,
  // Versions
  val expoSdkVersion: String? = null,
  val reactNativeVersion: String? = null,
  val clientVersion: String? = null,
  // Other
  val languageTag: String? = null,
  // Process that started the session. Used to attribute OS exit records.
  val processId: Int? = null
)

@Entity(
  tableName = "metrics",
  indices = [Index("sessionId")],
  foreignKeys = [
    ForeignKey(
      entity = Session::class,
      parentColumns = ["id"],
      childColumns = ["sessionId"],
      onDelete = ForeignKey.CASCADE
    )
  ]
)
@Serializable
internal data class Metric(
  @PrimaryKey(autoGenerate = true) val id: Long = 0,
  val sessionId: String,
  // ISO 8601 date string
  val timestamp: String,
  val category: String,
  val name: String,
  val value: Double,
  val routeName: String? = null,
  val updateId: String? = null,
  // JSON string
  val params: String? = null
)

internal data class SessionWithMetrics(
  @Embedded val session: Session,
  @Relation(
    parentColumn = "id",
    entityColumn = "sessionId"
  )
  val metrics: List<Metric>,
  /** Only populated by relation-backed `SessionDao` queries. */
  @Relation(
    parentColumn = "id",
    entityColumn = "sessionId"
  )
  val logs: List<LogRecord> = emptyList()
)

@Entity(
  tableName = "logs",
  indices = [Index("sessionId")],
  foreignKeys = [
    ForeignKey(
      entity = Session::class,
      parentColumns = ["id"],
      childColumns = ["sessionId"],
      onDelete = ForeignKey.CASCADE
    )
  ]
)
@Serializable
internal data class LogRecord(
  @PrimaryKey(autoGenerate = true) val id: Long = 0,
  val sessionId: String,
  // ISO 8601 date string
  val timestamp: String,
  val name: String,
  val body: String? = null,
  // Lowercase severity case name (`trace`, `debug`, `info`, `warn`, `error`, `fatal`).
  val severity: String,
  // JSON string. Typed encoding happens at OTel time, not at storage time.
  val attributes: String? = null,
  val droppedAttributesCount: Int = 0
)

@Entity(
  tableName = "crash_reports",
  indices = [Index(value = ["sessionId"], unique = true)],
  foreignKeys = [
    ForeignKey(
      entity = Session::class,
      parentColumns = ["id"],
      childColumns = ["sessionId"],
      onDelete = ForeignKey.CASCADE
    )
  ]
)
internal data class CrashReportEntity(
  /** unique id, so that orphaned crash reports can be identified */
  @PrimaryKey val id: String = UUID.randomUUID().toString(),
  /** Owning session id, or `null` for an orphan report. Unique among non-null values. */
  val sessionId: String? = null,
  /** JSON-encoded `CrashReport` payload. */
  val payload: String,
  /**
   * ISO 8601 insert time. Only used to age out orphan reports (`sessionId` is
   * null) — attributed reports are pruned with their session via the FK cascade.
   */
  val createdAt: String
)

internal data class SessionWithChildren(
  @Embedded val session: Session,
  @Relation(parentColumn = "id", entityColumn = "sessionId")
  val metrics: List<Metric>,
  @Relation(parentColumn = "id", entityColumn = "sessionId")
  val logs: List<LogRecord> = emptyList(),
  @Relation(parentColumn = "id", entityColumn = "sessionId")
  val crashReports: List<CrashReportEntity> = emptyList()
) {
  /** The session's attributed crash report payload, or `null` if it didn't crash. */
  val crashReportPayload: String?
    get() = crashReports.firstOrNull()?.payload
}

@Dao
internal interface MetricDao {
  @Insert(onConflict = OnConflictStrategy.IGNORE)
  suspend fun insert(metric: Metric)

  @Insert(onConflict = OnConflictStrategy.IGNORE)
  suspend fun insertAll(metrics: List<Metric>)

  @Delete
  suspend fun delete(metrics: List<Metric>)

  @Query("SELECT * FROM metrics WHERE id > :afterId ORDER BY id ASC LIMIT :limit")
  suspend fun getAfterId(afterId: Long, limit: Int): List<Metric>

  @Query("SELECT MAX(id) FROM metrics")
  suspend fun getMaxId(): Long?

  @Query("SELECT * FROM metrics WHERE sessionId = :sessionId ORDER BY timestamp ASC")
  suspend fun getMetricsForSession(sessionId: String): List<Metric>
}

@Dao
internal interface LogDao {
  @Insert(onConflict = OnConflictStrategy.IGNORE)
  suspend fun insertAll(logs: List<LogRecord>)

  @Delete
  suspend fun delete(logs: List<LogRecord>)

  @Query("SELECT * FROM logs WHERE id > :afterId ORDER BY id ASC LIMIT :limit")
  suspend fun getAfterId(afterId: Long, limit: Int): List<LogRecord>

  @Query("SELECT MAX(id) FROM logs")
  suspend fun getMaxId(): Long?

  @Query("DELETE FROM logs WHERE timestamp < :cutoffTimestamp")
  suspend fun deleteLogsOlderThan(cutoffTimestamp: String)

  @Query("SELECT * FROM logs WHERE sessionId = :sessionId ORDER BY timestamp ASC")
  suspend fun getLogsForSession(sessionId: String): List<LogRecord>
}

@Dao
internal interface CrashReportDao {
  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun upsert(crashReport: CrashReportEntity)

  @Query("SELECT * FROM crash_reports WHERE sessionId = :sessionId")
  suspend fun getBySessionId(sessionId: String): CrashReportEntity?

  // Every stored crash report, newest first. Orphans (no owning session) have a
  // null `sessionId`; attributed reports carry theirs.
  @Query("SELECT * FROM crash_reports ORDER BY createdAt DESC")
  suspend fun getAll(): List<CrashReportEntity>

  // Ages out orphan reports (no owning session) past the retention window.
  // Attributed reports need no query here — the FK cascade prunes them with
  // their session in `deleteSessionsOlderThan`.
  @Query("DELETE FROM crash_reports WHERE createdAt < :cutoffTimestamp AND sessionId IS NULL")
  suspend fun deleteOrphansOlderThan(cutoffTimestamp: String)

  @Query("DELETE FROM crash_reports")
  suspend fun deleteAll()
}

@Dao
internal interface SessionDao {
  @Insert(onConflict = OnConflictStrategy.IGNORE)
  suspend fun insert(session: Session)

  @Query("SELECT * FROM sessions WHERE id = :id")
  suspend fun getById(id: String): Session?

  @Query("SELECT * FROM sessions WHERE id IN (:ids)")
  suspend fun getByIds(ids: List<String>): List<Session>

  // A JS reload starts a new session in the same process, so the newest one wins. A session that
  // ended before `aliveAt` was stopped, or belongs to an earlier process that had the same pid.
  // After a reboot, the running process can reuse the pid while the clock is behind, so its session
  // is never a match.
  @Query(
    "SELECT id FROM sessions " +
      "WHERE processId = :processId AND startTimestamp <= :aliveAt " +
      "AND (endTimestamp IS NULL OR endTimestamp >= :aliveAt) " +
      "AND id IS NOT :currentSessionId " +
      "ORDER BY startTimestamp DESC LIMIT 1"
  )
  suspend fun getSessionIdForProcess(processId: Int, aliveAt: String, currentSessionId: String?): String?

  // A process can record an event before its session starts. The first session of the process that
  // started at or after the event is its main session, or the crash session created for it.
  @Query(
    "SELECT id FROM sessions " +
      "WHERE processId = :processId AND startTimestamp >= :startedAfter " +
      "AND id IS NOT :currentSessionId " +
      "ORDER BY startTimestamp ASC LIMIT 1"
  )
  suspend fun getFirstSessionIdForProcessAfter(processId: Int, startedAfter: String, currentSessionId: String?): String?

  @Query("UPDATE sessions SET isActive = 0, endTimestamp = :endTimestamp WHERE id = :id")
  suspend fun stopSessionAt(
    id: String,
    endTimestamp: String
  )

  // Stamps stale sessions as ended at `:timestamp`. Used at module creation
  // to clean up sessions left behind when the previous process died (force-quit,
  // OOM kill, crash) without an `OnActivityDestroys` callback.
  @Query("UPDATE sessions SET isActive = 0, endTimestamp = :timestamp WHERE startTimestamp < :timestamp AND endTimestamp IS NULL")
  suspend fun deactivateAllSessionsBefore(timestamp: String)

  // Drops sessions whose `startTimestamp` is older than the cutoff. Cascade
  // deletes their metrics via the foreign-key relation. Live (`isActive = 1`)
  // sessions are excluded so a long-running process doesn't lose its current
  // session out from under it.
  @Query("DELETE FROM sessions WHERE startTimestamp < :cutoffTimestamp AND isActive = 0")
  suspend fun deleteSessionsOlderThan(cutoffTimestamp: String)

  @Query("UPDATE sessions SET environment = :environment WHERE id = :id")
  suspend fun updateEnvironment(
    id: String,
    environment: String
  )

  @Query("UPDATE sessions SET environment = :environment WHERE isActive = 1")
  suspend fun updateEnvironmentForActiveSessions(environment: String)

  @Query("DELETE FROM sessions")
  suspend fun deleteAll()

  @Transaction
  @Query("SELECT * FROM sessions WHERE isActive = 0 ORDER BY startTimestamp DESC")
  suspend fun getInactive(): List<SessionWithChildren>

  @Transaction
  @Query("SELECT * FROM sessions WHERE id = :id")
  suspend fun getSessionWithMetricsBySessionId(id: String): SessionWithMetrics?
}
