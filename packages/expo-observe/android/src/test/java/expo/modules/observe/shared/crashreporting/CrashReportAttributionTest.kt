package expo.modules.observe.shared.crashreporting

import expo.modules.observe.shared.ObserveConsentGrantedRule
import org.junit.Rule
import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import expo.modules.observe.shared.storage.MetricsDatabase
import expo.modules.observe.shared.storage.SessionManager
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Covers `attributeAndStoreCrashReport` — the session-aware half of crash processing. */
@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class CrashReportAttributionTest {
  @get:Rule
  val observeConsent = ObserveConsentGrantedRule()

  private lateinit var database: MetricsDatabase
  private lateinit var sessionManager: SessionManager

  @Before
  fun setUp() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    database = Room
      .inMemoryDatabaseBuilder(context, MetricsDatabase::class.java)
      .allowMainThreadQueries()
      .build()
    sessionManager = SessionManager(context, database)
  }

  @After
  fun tearDown() {
    database.close()
  }

  private suspend fun attribute(
    sessionId: String?,
    origin: CrashOrigin,
    message: String = "boom"
  ) =
    attributeAndStoreCrashReport(
      sessionManager = sessionManager,
      sessionId = sessionId,
      origin = origin,
      report = report(message)
    )

  private fun report(message: String = "boom"): CrashReport =
    CrashReport.fromThrowable(
      throwable = IllegalStateException(message),
      crashTimestamp = "2026-06-12T10:00:00.000Z",
      ingestedAt = "2026-06-12T10:05:00.000Z",
      appVersion = "1.0.0"
    )

  private suspend fun storedMessage(sessionId: String): String? =
    sessionManager.getCrashReport(sessionId)
      ?.let { CrashReport.decodeFromJsonString(it) }
      ?.exceptionReason

  // Reports stored unattributed — the orphans among all stored reports.
  private suspend fun orphanCount(): Int =
    sessionManager.getAllCrashReports().count { it.sessionId == null }

  // region JVM crash files (embedded id)

  @Test
  fun `stores a file report under its embedded session id`() =
    runTest {
      sessionManager.startSessionWithIdAt("crashed-session", "2023-11-14T22:00:00.000Z")

      attribute("crashed-session", CrashOrigin.JvmFile)

      assertEquals("java.lang.IllegalStateException: boom", storedMessage("crashed-session"))
      assertEquals(listOf("native.exception"), sessionManager.getLogsForSession("crashed-session").map { it.name })
    }

  @Test
  fun `does not duplicate the crash log when a report is reprocessed`() =
    runTest {
      sessionManager.startSessionWithIdAt("crashed-session", "2023-11-14T22:00:00.000Z")

      attribute("crashed-session", CrashOrigin.JvmFile)
      attribute("crashed-session", CrashOrigin.JvmFile)

      assertEquals(1, sessionManager.getLogsForSession("crashed-session").size)
    }

  @Test
  fun `stores a file report as an orphan when its session row never persisted`() =
    runTest {
      // A crash whose session row never landed can't satisfy the FK, so it's
      // stored unattributed rather than dropped.
      attribute("never-persisted", CrashOrigin.JvmFile)

      assertNull(sessionManager.getCrashReport("never-persisted"))
      assertEquals(1, orphanCount())
      assertEquals(0, sessionManager.getLogsForSession("never-persisted").size)
    }

  @Test
  fun `stores an id-less file report as an orphan`() =
    runTest {
      // A crash before the main session existed carries no id.
      attribute(null, CrashOrigin.JvmFile)

      assertEquals(1, orphanCount())
      assertEquals(0, sessionManager.getLogsForSession("current").size)
    }

  // endregion

  // region Exit records (no id) → session of the dead process

  @Test
  fun `attributes an exit record to the session of its process`() =
    runTest {
      sessionManager.startSessionWithIdAt("crashed", "2026-06-12T08:00:00.000Z", processId = DEAD_PID)
      sessionManager.startSessionWithIdAt("other-process", "2026-06-12T09:00:00.000Z", processId = 200)

      attribute(null, exitRecord, message = "native")

      assertEquals("java.lang.IllegalStateException: native", storedMessage("crashed"))
      assertNull(sessionManager.getCrashReport("other-process"))
      assertEquals(listOf("native.exception"), sessionManager.getLogsForSession("crashed").map { it.name })
    }

  @Test
  fun `orphans an exit record whose process has no session even when an older session exists`() =
    runTest {
      // The dead process never wrote a session row. The older session belongs to
      // another process that already ended, so it must not get the crash.
      sessionManager.startSessionWithIdAt("older", "2026-06-12T08:00:00.000Z", processId = 200)

      attribute(null, exitRecord)

      assertNull(sessionManager.getCrashReport("older"))
      assertEquals(0, sessionManager.getLogsForSession("older").size)
      assertEquals(1, orphanCount())
    }

  @Test
  fun `logs a background low-memory kill as an event without a crash report`() =
    runTest {
      sessionManager.startSessionWithIdAt("killed", "2026-06-12T09:00:00.000Z", processId = DEAD_PID)
      val kill = CrashReport(
        appVersion = "1.0.0",
        timestampBegin = "2026-06-12T10:00:00.000Z",
        ingestedAt = "2026-06-12T10:05:00.000Z",
        exitKind = ExitKind.LOW_MEMORY,
        isForeground = false
      )

      attributeAndStoreCrashReport(sessionManager, null, exitRecord, kill)

      assertNull(sessionManager.getCrashReport("killed"))
      assertEquals(0, orphanCount())
      val log = sessionManager.getLogsForSession("killed").single()
      assertEquals("native.low_memory_kill", log.name)
      assertEquals("info", log.severity)
    }

  @Test
  fun `does not log a background low-memory kill whose process has no session`() =
    runTest {
      sessionManager.startSessionWithIdAt("older", "2026-06-12T08:00:00.000Z", processId = 200)
      val kill = CrashReport(
        appVersion = "1.0.0",
        timestampBegin = "2026-06-12T10:00:00.000Z",
        ingestedAt = "2026-06-12T10:05:00.000Z",
        exitKind = ExitKind.LOW_MEMORY,
        isForeground = false
      )

      attributeAndStoreCrashReport(sessionManager, null, exitRecord, kill)

      assertEquals(0, sessionManager.getLogsForSession("older").size)
      assertEquals(0, orphanCount())
    }

  @Test
  fun `attributes an exit record to the last session of its process that started before the death`() =
    runTest {
      // The report's crash moment is 2026-06-12T10:00. A JS reload started a second session.
      sessionManager.startSessionWithIdAt("first", "2026-06-12T08:00:00.000Z", processId = DEAD_PID)
      sessionManager.startSessionWithIdAt("crashed", "2026-06-12T09:00:00.000Z", processId = DEAD_PID)
      // A reused pid in a later process.
      sessionManager.startSessionWithIdAt("later", "2026-06-12T11:00:00.000Z", processId = DEAD_PID)

      attribute(null, exitRecord)

      assertEquals("java.lang.IllegalStateException: boom", storedMessage("crashed"))
      assertNull(sessionManager.getCrashReport("first"))
      assertNull(sessionManager.getCrashReport("later"))
    }

  @Test
  fun `stores an exit record as an orphan when there are no sessions at all`() =
    runTest {
      attribute(null, exitRecord)

      assertEquals(1, orphanCount())
    }

  @Test
  fun `orphans an exit record when the session of its process already has a report`() =
    runTest {
      // A file already stored a (richer) report for "crashed" this run, so an
      // exit record resolving to "crashed" must not overwrite it.
      sessionManager.startSessionWithIdAt("crashed", "2026-06-12T09:00:00.000Z", processId = DEAD_PID)

      attribute("crashed", CrashOrigin.JvmFile, message = "from file")
      attribute(null, exitRecord, message = "from record")

      assertEquals("java.lang.IllegalStateException: from file", storedMessage("crashed"))
      // The exit record landed as a separate orphan, not overwriting "crashed".
      assertEquals(1, orphanCount())
    }

  // endregion

  // region Failure

  @Test
  fun `swallows a database write failure`() =
    runTest {
      database.close()

      // Must not throw — a failed persist is logged and swallowed so it can't
      // crash the next launch.
      attribute("crashed-session", CrashOrigin.JvmFile)
    }

  // endregion

  private companion object {
    const val DEAD_PID = 100
    val exitRecord = CrashOrigin.ExitRecord(pid = DEAD_PID)
  }
}
