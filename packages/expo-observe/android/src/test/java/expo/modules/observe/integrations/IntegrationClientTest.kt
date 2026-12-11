package expo.modules.observe.integrations

import expo.modules.observe.shared.logevents.Severity
import expo.modules.observeinterface.ObserveAttributeValue
import expo.modules.observeinterface.ObserveErrorReport
import expo.modules.observeinterface.ObserveEvent
import expo.modules.observeinterface.ObserveSeverity
import expo.modules.observeinterface.ObserveWarningReport
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class IntegrationClientTest {
  private val recorder = RecordingRecorder()

  private fun client(config: Map<String, Any?> = emptyMap()) = IntegrationClient("lib", config, recorder)

  @Test
  fun `records an error with the integration name`() {
    assertTrue(client().reportError(ObserveErrorReport(type = "lib.error", message = "boom", code = "E1")))

    val (report, integration) = recorder.errors.single()
    assertEquals("lib", integration)
    assertEquals("E1", report.code)
  }

  @Test
  fun `records a warning as a warn event with the message and the code as attributes`() {
    client().reportWarning(
      ObserveWarningReport(
        name = "lib.warning",
        displayName = "Lib warning",
        message = "careful",
        code = "W1",
        attributes = mapOf("count" to ObserveAttributeValue.NumberValue(2.0))
      )
    )

    val event = recorder.events.single()
    assertEquals(Severity.WARN, event.severity)
    assertEquals("careful", event.body)
    assertEquals("Lib warning", event.displayName)
    assertEquals(mapOf("count" to 2.0, "message" to "careful", "code" to "W1"), event.attributes)
  }

  @Test
  fun `caps the message attribute of a warning but not its body`() {
    val message = "x".repeat(IntegrationClient.MAX_MESSAGE_ATTRIBUTE_LENGTH + 10)

    client().reportWarning(ObserveWarningReport(name = "lib.warning", message = message))

    val event = recorder.events.single()
    assertEquals(message, event.body)
    assertEquals(IntegrationClient.MAX_MESSAGE_ATTRIBUTE_LENGTH, (event.attributes["message"] as String).length)
  }

  @Test
  fun `drops errors and warnings whose code the config ignores`() {
    val client = client(mapOf("ignoredCodes" to listOf("E1", 5)))

    assertFalse(client.reportError(ObserveErrorReport(type = "lib.error", message = "a", code = "E1")))
    assertFalse(client.reportWarning(ObserveWarningReport(name = "lib.warning", message = "b", code = "E1")))
    assertTrue(client.reportError(ObserveErrorReport(type = "lib.error", message = "c", code = "E2")))
    assertTrue(client.reportError(ObserveErrorReport(type = "lib.error", message = "d")))

    assertEquals(listOf("c", "d"), recorder.errors.map { it.first.message })
    assertTrue(recorder.events.isEmpty())
  }

  @Test
  fun `reports nothing without consent`() {
    recorder.isConsentGranted = false
    val client = client()

    assertFalse(client.reportError(ObserveErrorReport(type = "lib.error", message = "a")))
    assertFalse(client.reportWarning(ObserveWarningReport(name = "lib.warning", message = "b")))
    assertFalse(client.logEvent(ObserveEvent(name = "lib.event")))
    assertTrue(recorder.errors.isEmpty())
    assertTrue(recorder.events.isEmpty())
  }

  @Test
  fun `does nothing after invalidate`() {
    val client = client()
    client.invalidate()

    assertFalse(client.reportError(ObserveErrorReport(type = "lib.error", message = "a")))
    assertFalse(client.logEvent(ObserveEvent(name = "lib.event")))
    assertTrue(recorder.errors.isEmpty())
    assertTrue(recorder.events.isEmpty())
  }

  @Test
  fun `records an event with its severity`() {
    client().logEvent(
      ObserveEvent(
        name = "lib.event",
        body = "body",
        attributes = mapOf("ok" to ObserveAttributeValue.BooleanValue(true)),
        severity = ObserveSeverity.DEBUG
      )
    )

    val event = recorder.events.single()
    assertEquals(Severity.DEBUG, event.severity)
    assertEquals(mapOf("ok" to true), event.attributes)
    assertEquals("lib", event.integration)
  }
}
