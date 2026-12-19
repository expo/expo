package expo.modules.observe.integrations

import expo.modules.observeinterface.ObserveAttributeValue
import expo.modules.observeinterface.ObserveErrorReport
import expo.modules.observeinterface.ObserveEvent
import expo.modules.observeinterface.ObserveSeverity
import expo.modules.observeinterface.ObserveWarningReport
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class ObserveIntegrationClientTest {
  @Test
  fun `JsObserveErrorReport converts every field`() {
    val report = JsObserveErrorReport(
      type = "lib.error",
      message = "boom",
      stacktrace = "at f",
      code = "Code",
      persistImmediately = true
    ).toReport()

    assertEquals(
      ObserveErrorReport(
        type = "lib.error",
        message = "boom",
        stacktrace = "at f",
        code = "Code",
        persistImmediately = true
      ),
      report
    )
  }

  @Test
  fun `JsObserveWarningReport converts every field and the attributes`() {
    val report = JsObserveWarningReport(
      name = "lib.warning",
      displayName = "Lib warning",
      message = "slow",
      code = "Slow",
      attributes = mapOf("label" to "x", "count" to 2, "ratio" to 0.5, "enabled" to true)
    ).toReport()

    assertEquals(
      ObserveWarningReport(
        name = "lib.warning",
        displayName = "Lib warning",
        message = "slow",
        code = "Slow",
        attributes = mapOf(
          "label" to ObserveAttributeValue.StringValue("x"),
          "count" to ObserveAttributeValue.NumberValue(2.0),
          "ratio" to ObserveAttributeValue.NumberValue(0.5),
          "enabled" to ObserveAttributeValue.BooleanValue(true)
        )
      ),
      report
    )
  }

  @Test
  fun `JsObserveEvent converts every field and the severity`() {
    val event = JsObserveEvent(
      name = "lib.event",
      displayName = "Lib event",
      body = "body",
      attributes = mapOf("label" to "x"),
      severity = "debug"
    ).toEvent()

    assertEquals(
      ObserveEvent(
        name = "lib.event",
        displayName = "Lib event",
        body = "body",
        attributes = mapOf("label" to ObserveAttributeValue.StringValue("x")),
        severity = ObserveSeverity.DEBUG
      ),
      event
    )
  }

  @Test
  fun `JsObserveEvent falls back to the info severity for a missing or unknown severity`() {
    assertEquals(ObserveSeverity.INFO, JsObserveEvent(name = "lib.event").toEvent().severity)
    assertEquals(
      ObserveSeverity.INFO,
      JsObserveEvent(name = "lib.event", severity = "verbose").toEvent().severity
    )
  }

  @Test
  fun `missing attributes convert to an empty map`() {
    assertEquals(
      emptyMap<String, ObserveAttributeValue>(),
      JsObserveEvent(name = "lib.event").toEvent().attributes
    )
    assertEquals(
      emptyMap<String, ObserveAttributeValue>(),
      JsObserveWarningReport(name = "lib.warning", message = "slow").toReport().attributes
    )
  }

  @Test
  fun `an attribute of another type throws`() {
    listOf(null, mapOf("nested" to 1), listOf(1)).forEach { value ->
      assertThrows(IllegalArgumentException::class.java) {
        JsObserveWarningReport(
          name = "lib.warning",
          message = "slow",
          attributes = mapOf("value" to value)
        ).toReport()
      }
      assertThrows(IllegalArgumentException::class.java) {
        JsObserveEvent(name = "lib.event", attributes = mapOf("value" to value)).toEvent()
      }
    }
  }
}
