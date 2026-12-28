package expo.modules.observe.shared.jserrors

import androidx.test.core.app.ApplicationProvider
import expo.modules.observe.shared.ObserveConsentGrantedRule
import expo.modules.observe.shared.logevents.Severity
import expo.modules.observe.shared.storage.LogRecord
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class IntegrationReportsTest {
  @get:Rule
  val observeConsent = ObserveConsentGrantedRule()

  private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
  private val written = mutableListOf<LogRecord>()

  @Before
  fun setUp() {
    IntegrationReports.reset()
    PendingErrorStore.directory(context).deleteRecursively()
  }

  @After
  fun tearDown() {
    IntegrationReports.reset()
    PendingErrorStore.directory(context).deleteRecursively()
  }

  @Test
  fun `records an integration error with the source, code, and integration name`() {
    IntegrationReports.attach("session") { written.addAll(it) }

    IntegrationReports.reportIntegrationError(
      integration = "expo-updates",
      type = "updates.error",
      message = "UpdateFailedToLoad: boom",
      code = "UpdateFailedToLoad"
    )

    val record = written.single()
    val attributes = record.attributes ?: ""
    assertEquals("js.exception", record.name)
    assertEquals("error", record.severity)
    assertTrue(attributes.contains("\"expo.error.source\":\"integration\""))
    assertTrue(attributes.contains("\"expo.error.is_fatal\":false"))
    assertTrue(attributes.contains("\"expo.error.code\":\"UpdateFailedToLoad\""))
    assertTrue(attributes.contains("\"expo.integration.name\":\"expo-updates\""))
  }

  @Test
  fun `keeps records made before the session attaches and writes them on attach`() {
    IntegrationReports.reportIntegrationError(integration = "lib", type = "lib.error", message = "early")
    IntegrationReports.logIntegrationEvent(integration = "lib", name = "lib.event")
    assertTrue(written.isEmpty())

    IntegrationReports.attach("session") { written.addAll(it) }

    assertEquals(listOf("js.exception", "lib.event"), written.map { it.name })
  }

  @Test
  fun `drops records past the limit while no session is attached`() {
    repeat(IntegrationReports.MAX_PENDING_RECORDS + 5) {
      IntegrationReports.logIntegrationEvent(integration = "lib", name = "lib.event")
    }

    IntegrationReports.attach("session") { written.addAll(it) }

    assertEquals(IntegrationReports.MAX_PENDING_RECORDS, written.size)
  }

  @Test
  fun `keeps records in memory after the session detaches`() {
    IntegrationReports.attach("first") { written.addAll(it) }
    IntegrationReports.detach("first")

    IntegrationReports.logIntegrationEvent(integration = "lib", name = "lib.event")
    assertTrue(written.isEmpty())

    val second = mutableListOf<LogRecord>()
    IntegrationReports.attach("second") { second.addAll(it) }
    assertEquals(1, second.size)
  }

  @Test
  fun `ignores a detach of a session that is not attached`() {
    IntegrationReports.attach("second") { written.addAll(it) }
    IntegrationReports.detach("first")

    IntegrationReports.logIntegrationEvent(integration = "lib", name = "lib.event")

    assertEquals(1, written.size)
  }

  @Test
  fun `adds the integration name after the reserved attributes are dropped`() {
    IntegrationReports.attach("session") { written.addAll(it) }

    val isRecorded = IntegrationReports.logIntegrationEvent(
      integration = "expo-updates",
      name = "updates.warning",
      displayName = "Updates warning",
      body = "body",
      attributes = mapOf("code" to "X", "expo.integration.name" to "spoofed"),
      severity = Severity.WARN
    )

    assertTrue(isRecorded)
    val record = written.single()
    val attributes = record.attributes ?: ""
    assertEquals("warn", record.severity)
    assertEquals("body", record.body)
    assertTrue(attributes.contains("\"expo.integration.name\":\"expo-updates\""))
    assertFalse(attributes.contains("spoofed"))
    assertTrue(attributes.contains("\"code\":\"X\""))
  }

  @Test
  fun `returns false and records nothing for an event name that is not valid`() {
    IntegrationReports.attach("session") { written.addAll(it) }

    assertFalse(IntegrationReports.logIntegrationEvent(integration = "lib", name = "expo.reserved"))
    assertFalse(IntegrationReports.logIntegrationEvent(integration = "lib", name = "  "))
    assertTrue(written.isEmpty())
  }

  @Test
  fun `writes a persisted error to disk with the attached session`() {
    IntegrationReports.initialize(context)
    IntegrationReports.attach("session") { written.addAll(it) }

    IntegrationReports.reportIntegrationError(
      integration = "expo-updates",
      type = "updates.error_recovery",
      message = "boom",
      code = "JSRuntimeError",
      persistImmediately = true
    )

    assertTrue(written.isEmpty())
    val pending = PendingErrorStore.drain(context).single()
    assertEquals("session", pending.sessionId)
    assertEquals(false, pending.isFatal)
    assertEquals("JSRuntimeError", pending.code)
    assertEquals("expo-updates", pending.integration)
    assertEquals(android.os.Process.myPid(), pending.processId)
  }

  @Test
  fun `writes a persisted error without a session before the session attaches`() {
    IntegrationReports.initialize(context)

    IntegrationReports.reportIntegrationError(
      integration = "expo-updates",
      type = "updates.error_recovery",
      message = "boom",
      persistImmediately = true
    )

    val pending = PendingErrorStore.drain(context).single()
    assertNull(pending.sessionId)
    assertEquals(android.os.Process.myPid(), pending.processId)
  }
}
