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
  fun `only the none compression turns gzip off`() {
    val cases = mapOf(
      null to true,
      "\"gzip\"" to true,
      "\"none\"" to false,
      "\"deflate\"" to true,
      "false" to true
    )
    for ((compression, expected) in cases) {
      val observe = compression?.let { """{"compression":$it}""" } ?: "{}"
      val manifest = Json.parseToJsonElement("""{"extra":{"eas":{"observe":$observe}}}""") as JsonObject
      assertEquals("compression $compression", expected, ExpoManifest(manifest).useGzip)
    }
  }
}
