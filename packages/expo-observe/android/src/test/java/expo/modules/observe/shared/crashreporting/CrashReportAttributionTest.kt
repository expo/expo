package expo.modules.observe.shared.crashreporting

import expo.modules.observe.shared.AppMetadata
import expo.modules.observe.shared.AppUpdatesInfo
import expo.modules.observe.shared.ObserveConsentGrantedRule
import org.junit.Rule
import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import expo.modules.observe.shared.storage.MetricsDatabase
import expo.modules.observe.shared.storage.Session
import expo.modules.observe.shared.storage.SessionManager
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
    message: String = "boom",
    crashTimestamp: String = CRASH_TIME,
    currentSessionId: String? = null
  ) =
    attributeAndStoreCrashReport(
      sessionManager = sessionManager,
      sessionId = sessionId,
      currentSessionId = currentSessionId,
      pid = DEAD_PID,
      report = report(message, crashTimestamp),
      metadata = metadata
    )

  private fun report(message: String = "boom", crashTimestamp: String = CRASH_TIME): CrashReport =
    CrashReport.fromThrowable(
      throwable = IllegalStateException(message),
      crashTimestamp = crashTimestamp,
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

  // Sessions created for a crashed process have no other source than the crash.
  private suspend fun sessionsOfDeadProcess(): List<Session> =
    sessionManager.getInactiveSessions().map { it.session }.filter { it.processId == DEAD_PID }

  private suspend fun assertCrashedProcessSession(message: String = "boom", crashTimestamp: String = CRASH_TIME) {
    val session = sessionsOfDeadProcess().single { it.startTimestamp == crashTimestamp }
    assertEquals(crashTimestamp, session.endTimestamp)
    assertFalse(session.isActive)
    assertNull(session.appVersion)
    assertNull(session.appBuildNumber)
    assertNull(session.appEasBuildId)
    assertNull(session.expoSdkVersion)
    assertNull(session.reactNativeVersion)
    assertNull(session.appUpdateId)
    assertNull(session.appUpdateRuntimeVersion)
    assertNull(session.appUpdateRequestHeaders)
    assertEquals(metadata.appIdentifier, session.appIdentifier)
    assertEquals(metadata.deviceOsVersion, session.deviceOsVersion)
    assertEquals(metadata.clientVersion, session.clientVersion)
    assertEquals("java.lang.IllegalStateException: $message", storedMessage(session.id))
    assertEquals(listOf("native.exception"), sessionManager.getLogsForSession(session.id).map { it.name })
  }

  // region JVM crash files (embedded id)

  @Test
  fun `stores a file report under its embedded session id`() =
    runTest {
      sessionManager.startSessionWithIdAt("crashed-session", "2023-11-14T22:00:00.000Z")

      attribute("crashed-session")

      assertEquals("java.lang.IllegalStateException: boom", storedMessage("crashed-session"))
      assertEquals(listOf("native.exception"), sessionManager.getLogsForSession("crashed-session").map { it.name })
    }

  @Test
  fun `does not duplicate the crash log when a report is reprocessed`() =
    runTest {
      sessionManager.startSessionWithIdAt("crashed-session", "2023-11-14T22:00:00.000Z")

      attribute("crashed-session")
      attribute("crashed-session")

      assertEquals(1, sessionManager.getLogsForSession("crashed-session").size)
    }

  @Test
  fun `creates the session that a file report names when its row never persisted`() =
    runTest {
      // An earlier process with the same pid died without ending its session. It is not the crashed process.
      sessionManager.startSessionWithIdAt("earlier-process", "2026-06-12T08:00:00.000Z", processId = DEAD_PID)

      attribute("never-persisted")

      assertNull(sessionManager.getCrashReport("earlier-process"))
      assertEquals("never-persisted", sessionsOfDeadProcess().single().id)
      assertCrashedProcessSession()
      assertEquals(0, orphanCount())
    }

  // endregion

  // region Reports with no session id → session of the dead process

  @Test
  fun `attributes an exit record to the session of its process`() =
    runTest {
      sessionManager.startSessionWithIdAt("crashed", "2026-06-12T08:00:00.000Z", processId = DEAD_PID)
      sessionManager.startSessionWithIdAt("other-process", "2026-06-12T09:00:00.000Z", processId = 200)

      attribute(null, message = "native")

      assertEquals("java.lang.IllegalStateException: native", storedMessage("crashed"))
      assertNull(sessionManager.getCrashReport("other-process"))
      assertEquals(listOf("native.exception"), sessionManager.getLogsForSession("crashed").map { it.name })
    }

  @Test
  fun `creates a session for an exit record whose process has no session even when an older session exists`() =
    runTest {
      // The dead process never wrote a session row. The older session belongs to
      // another process that already ended, so it must not get the crash.
      sessionManager.startSessionWithIdAt("older", "2026-06-12T08:00:00.000Z", processId = 200)

      attribute(null)

      assertNull(sessionManager.getCrashReport("older"))
      assertEquals(0, sessionManager.getLogsForSession("older").size)
      assertCrashedProcessSession()
      assertEquals(0, orphanCount())
    }

  @Test
  fun `creates a separate session for a later death of a process with the same pid`() =
    runTest {
      attribute(null, message = "first")
      attribute(null, message = "second", crashTimestamp = "2026-06-12T11:00:00.000Z")

      assertCrashedProcessSession(message = "first")
      assertCrashedProcessSession(message = "second", crashTimestamp = "2026-06-12T11:00:00.000Z")
      assertEquals(0, orphanCount())
    }

  @Test
  fun `does not create a second session when the same death is processed again`() =
    runTest {
      attribute(null)
      attribute(null)

      assertCrashedProcessSession()
      // The second report resolves to the created session, which already has one.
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

      attributeAndStoreCrashReport(sessionManager, null, null, DEAD_PID, kill, metadata = metadata)

      assertNull(sessionManager.getCrashReport("killed"))
      assertEquals(0, orphanCount())
      val log = sessionManager.getLogsForSession("killed").single()
      assertEquals("native.low_memory_kill", log.name)
      assertEquals("warn", log.severity)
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

      attributeAndStoreCrashReport(sessionManager, null, null, DEAD_PID, kill, metadata = metadata)

      assertEquals(0, sessionManager.getLogsForSession("older").size)
      assertEquals(0, orphanCount())
      assertEquals(emptyList<Session>(), sessionsOfDeadProcess())
    }

  @Test
  fun `attributes an exit record to the last session of its process that started before the death`() =
    runTest {
      // The report's crash moment is 2026-06-12T10:00. A JS reload started a second session.
      sessionManager.startSessionWithIdAt("first", "2026-06-12T08:00:00.000Z", processId = DEAD_PID)
      sessionManager.startSessionWithIdAt("crashed", "2026-06-12T09:00:00.000Z", processId = DEAD_PID)
      // A reused pid in a later process.
      sessionManager.startSessionWithIdAt("later", "2026-06-12T11:00:00.000Z", processId = DEAD_PID)

      attribute(null)

      assertEquals("java.lang.IllegalStateException: boom", storedMessage("crashed"))
      assertNull(sessionManager.getCrashReport("first"))
      assertNull(sessionManager.getCrashReport("later"))
    }

  @Test
  fun `does not attribute an exit record to the current session when it reuses the pid`() =
    runTest {
      // After a reboot the new process can reuse the pid, and a clock that moved back can put its
      // start before the earlier death.
      sessionManager.startSessionWithIdAt("current", "2026-06-12T09:00:00.000Z", processId = DEAD_PID)

      attribute(null, currentSessionId = "current")

      assertNull(sessionManager.getCrashReport("current"))
      assertCrashedProcessSession()
      assertEquals(0, orphanCount())
    }

  @Test
  fun `creates a session for an exit record when there are no sessions at all`() =
    runTest {
      attribute(null)

      assertCrashedProcessSession()
      assertEquals(0, orphanCount())
    }

  @Test
  fun `orphans an exit record when the session of its process already has a report`() =
    runTest {
      // A file already stored a (richer) report for "crashed" this run, so an
      // exit record resolving to "crashed" must not overwrite it.
      sessionManager.startSessionWithIdAt("crashed", "2026-06-12T09:00:00.000Z", processId = DEAD_PID)

      attribute("crashed", message = "from file")
      attribute(null, message = "from record")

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
      attribute("crashed-session")
    }

  // endregion

  private companion object {
    const val DEAD_PID = 100
    const val CRASH_TIME = "2026-06-12T10:00:00.000Z"
    val metadata = AppMetadata(
      appName = "Test",
      appIdentifier = "com.test.app",
      appVersion = "2.0.0",
      appBuildNumber = "2",
      appUpdatesInfo = AppUpdatesInfo("recovery-update", "2", mapOf("expo-channel-name" to "production")),
      appEasBuildId = "recovery-build",
      languageTag = null,
      deviceOs = "Android",
      deviceOsVersion = "14",
      deviceModel = null,
      deviceName = null,
      expoSdkVersion = "56.0.0",
      reactNativeVersion = "0.83.0",
      clientVersion = "1.0.0"
    )
  }
}
