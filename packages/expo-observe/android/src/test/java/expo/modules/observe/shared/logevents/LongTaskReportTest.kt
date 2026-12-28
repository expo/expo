package expo.modules.observe.shared.logevents

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class LongTaskReportTest {
  @Test
  fun `records a js_long_task warning with its duration`() {
    val record = longTaskLogRecord(sessionId = "s", durationMs = 812.5)
    val attributes: JsonObject = Json.parseToJsonElement(record.attributes!!).jsonObject

    assertEquals("s", record.sessionId)
    assertEquals("js.long_task", record.name)
    assertEquals("warn", record.severity)
    assertEquals(JsonObject(mapOf("expo.long_task.duration_ms" to JsonPrimitive(812.5))), attributes)
  }
}
