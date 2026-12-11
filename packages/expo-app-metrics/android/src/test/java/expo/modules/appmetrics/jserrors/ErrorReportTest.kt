package expo.modules.appmetrics.jserrors

import com.facebook.react.bridge.DynamicFromObject
import com.facebook.react.bridge.JavaOnlyMap
import expo.modules.kotlin.types.convert
import io.mockk.mockk
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.reflect.typeOf

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class ErrorReportTest {
  @Test
  fun `includes the component stack attribute when present`() {
    val report = ErrorReport(
      source = ErrorSource.ERROR_BOUNDARY,
      type = "Error",
      message = "boom",
      stacktrace = "at f (app.js:1:1)",
      componentStack = "at Boom (App.tsx:1:1)",
      isFatal = false
    )

    val attributes = report.toLogRecord(sessionId = "s").attributes ?: ""
    assertTrue(attributes.contains("expo.error.component_stack"))
    assertTrue(attributes.contains("at Boom"))
    assertEquals("errorBoundary", report.source.rawValue)
  }

  @Test
  fun `omits the component stack attribute when absent`() {
    val report = ErrorReport(
      source = ErrorSource.GLOBAL,
      type = "Error",
      message = "boom",
      stacktrace = "at f (app.js:1:1)",
      componentStack = null,
      isFatal = false
    )

    val attributes = report.toLogRecord(sessionId = "s").attributes ?: ""
    assertFalse(attributes.contains("expo.error.component_stack"))
  }

  @Test
  fun `tags a user-reported error with the reportedByUser source at error severity`() {
    val report = ErrorReport(
      source = ErrorSource.REPORTED_BY_USER,
      type = "TypeError",
      message = "nope",
      stacktrace = "at f (app.js:1:1)",
      isFatal = false
    )
    val record = report.toLogRecord(sessionId = "s")
    val attributes = record.attributes ?: ""
    assertTrue(attributes.contains("\"expo.error.source\":\"reportedByUser\""))
    assertEquals("js.exception", record.name)
    assertEquals("error", record.severity)
  }

  @Test
  fun `tags an integration-reported error with the integration source at error severity`() {
    val report = ErrorReport(
      source = ErrorSource.INTEGRATION,
      type = "reanimated.error",
      message = "[Reanimated] boom",
      stacktrace = "at f (app.js:1:1)",
      isFatal = false
    )
    val record = report.toLogRecord(sessionId = "s")
    val attributes = record.attributes ?: ""
    assertTrue(attributes.contains("\"expo.error.source\":\"integration\""))
    assertEquals("error", record.severity)
  }

  @Test
  fun `records the attributes of a reported error on its own record`() {
    val payload = JavaOnlyMap().apply {
      putString("source", "reportedByUser")
      putString("message", "boom")
      putMap(
        "attributes",
        JavaOnlyMap().apply {
          putString("api.operation", "syncCart")
          putDouble("http.status", 503.0)
          putBoolean("retried", true)
        }
      )
    }
    val report = convert(DynamicFromObject(payload), typeOf<ErrorReport>(), mockk()) as ErrorReport
    val record = report.toLogRecord(sessionId = "s")
    val attributes = Json.parseToJsonElement(record.attributes!!).jsonObject

    assertEquals(JsonPrimitive("syncCart"), attributes["api.operation"])
    assertEquals(JsonPrimitive(503.0), attributes["http.status"])
    assertEquals(JsonPrimitive(true), attributes["retried"])
    assertEquals(0, record.droppedAttributesCount)
  }

  @Test
  fun `drops reserved attribute keys of a reported error and counts them`() {
    val record = ErrorReport(
      source = ErrorSource.REPORTED_BY_USER,
      message = "boom"
    ).apply {
      attributes = mapOf("expo.error.source" to "spoofed", "session.id" to "spoofed", "screen" to "cart")
    }.toLogRecord(sessionId = "s")
    val attributes = Json.parseToJsonElement(record.attributes!!).jsonObject

    assertEquals(JsonPrimitive("reportedByUser"), attributes["expo.error.source"])
    assertFalse(attributes.containsKey("session.id"))
    assertEquals(JsonPrimitive("cart"), attributes["screen"])
    assertEquals(2, record.droppedAttributesCount)
  }

  @Test
  fun `drops caller exception keys of a reported error and counts them`() {
    val record = ErrorReport(
      source = ErrorSource.REPORTED_BY_USER,
      type = "TypeError",
      message = "boom"
    ).apply {
      attributes = mapOf("exception.type" to "X", "exception.message" to "spoofed", "exception.context" to "kept")
    }.toLogRecord(sessionId = "s")
    val attributes = Json.parseToJsonElement(record.attributes!!).jsonObject

    assertEquals(JsonPrimitive("TypeError"), attributes["exception.type"])
    assertEquals(JsonPrimitive("boom"), attributes["exception.message"])
    assertEquals(JsonPrimitive("kept"), attributes["exception.context"])
    assertEquals(2, record.droppedAttributesCount)
  }

  @Test
  fun `builds a js exception log from a pending fatal error`() {
    val record = PendingErrorStore.PendingError(
      source = "global",
      type = "Error",
      message = "boom",
      stacktrace = "at f (app.js:1:1)",
      sessionId = "s",
      timestamp = "2026-01-01T00:00:00Z"
    ).toLogRecord()

    assertEquals("js.exception", record.name)
    assertEquals("fatal", record.severity)
  }
}
