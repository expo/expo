package expo.modules.observe

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class ExpoManifestTest {
  @Test
  fun `compression defaults to gzip only for the Expo Observe endpoint`() {
    val customEndpoint = "\"https://otel.example.com\""
    val cases = listOf(
      Triple(null, null, true),
      Triple(null, "\"gzip\"", true),
      Triple(null, "\"none\"", false),
      Triple(null, "\"deflate\"", true),
      Triple(null, "false", true),
      Triple(customEndpoint, null, false),
      Triple(customEndpoint, "\"gzip\"", true),
      Triple(customEndpoint, "\"none\"", false),
      Triple(customEndpoint, "\"deflate\"", false)
    )
    for ((endpointUrl, compression, expected) in cases) {
      val fields = listOfNotNull(
        endpointUrl?.let { "\"endpointUrl\":$it" },
        compression?.let { "\"compression\":$it" }
      )
      val observe = fields.joinToString(",", prefix = "{", postfix = "}")
      val manifest = Json.parseToJsonElement("""{"extra":{"eas":{"observe":$observe}}}""") as JsonObject
      assertEquals("endpointUrl $endpointUrl, compression $compression", expected, ExpoManifest(manifest).useGzip)
    }
  }
}
