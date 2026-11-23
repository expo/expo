package expo.modules.observe.integrations

import expo.modules.observeinterface.ObserveErrorReport
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class IntegrationHostTest {
  private val recorder = RecordingRecorder()
  private val host = IntegrationHost(recorder)

  @Test
  fun `sets up an integration that the config enables`() {
    val integration = TestIntegration("a")
    host.register(integration)

    host.apply(mapOf("a" to """{"x":1}"""))

    assertEquals(listOf(mapOf<String, Any?>("x" to 1L)), integration.configs.map(::normalizeNumbers))
  }

  @Test
  fun `does not set up an integration before a config is applied`() {
    val integration = TestIntegration("a")
    host.register(integration)

    assertTrue(integration.configs.isEmpty())
  }

  @Test
  fun `sets up an integration that registers after the config`() {
    host.apply(mapOf("a" to "{}"))
    val integration = TestIntegration("a")

    host.register(integration)

    assertEquals(1, integration.configs.size)
  }

  @Test
  fun `does not set up an integration that the config does not enable`() {
    val integration = TestIntegration("a")
    host.register(integration)

    host.apply(mapOf("b" to "{}"))

    assertTrue(integration.configs.isEmpty())
  }

  @Test
  fun `keeps an integration running when its config does not change`() {
    val integration = TestIntegration("a")
    host.register(integration)

    host.apply(mapOf("a" to "{}"))
    host.apply(mapOf("a" to "{}", "b" to "{}"))

    assertEquals(1, integration.configs.size)
    assertEquals(0, integration.teardownCount)
  }

  @Test
  fun `tears down and sets up again with a new client when the config changes`() {
    val integration = TestIntegration("a")
    host.register(integration)

    host.apply(mapOf("a" to "{}"))
    host.apply(mapOf("a" to """{"x":true}"""))

    assertEquals(2, integration.configs.size)
    assertEquals(1, integration.teardownCount)
    assertFalse(integration.clients[0] === integration.clients[1])
    assertFalse(integration.clients[0].reportError(ObserveErrorReport(type = "t", message = "m")))
  }

  @Test
  fun `tears down an integration that the config turns off and stops its client`() {
    val integration = TestIntegration("a")
    host.register(integration)
    host.apply(mapOf("a" to "{}"))

    host.apply(emptyMap())

    assertEquals(1, integration.teardownCount)
    assertFalse(integration.clients.single().reportError(ObserveErrorReport(type = "t", message = "m")))
    assertTrue(recorder.errors.isEmpty())
  }

  @Test
  fun `passes the config options to the client`() {
    val integration = TestIntegration("a")
    host.register(integration)

    host.apply(mapOf("a" to """{"ignoredCodes":["E1"]}"""))

    val client = integration.clients.single()
    assertFalse(client.reportError(ObserveErrorReport(type = "t", message = "m", code = "E1")))
    assertTrue(client.reportError(ObserveErrorReport(type = "t", message = "m", code = "E2")))
  }

  @Test
  fun `retries a setup that throws only when the config changes`() {
    val integration = TestIntegration("a", setupError = IllegalStateException("boom"))
    host.register(integration)

    host.apply(mapOf("a" to "{}"))
    host.apply(mapOf("a" to "{}"))
    assertEquals(1, integration.configs.size)
    assertFalse(integration.clients.single().reportError(ObserveErrorReport(type = "t", message = "m")))

    host.apply(mapOf("a" to """{"x":1}"""))
    assertEquals(2, integration.configs.size)
  }

  @Test
  fun `ignores a second integration with the same name`() {
    val first = TestIntegration("a")
    val second = TestIntegration("a")
    host.register(first)
    host.register(second)

    host.apply(mapOf("a" to "{}"))

    assertEquals(1, first.configs.size)
    assertTrue(second.configs.isEmpty())
  }

  @Test
  fun `knows which native integrations are registered`() {
    host.register(TestIntegration("a"))

    assertTrue(host.isRegistered("a"))
    assertFalse(host.isRegistered("b"))
  }

  @Test
  fun `does not set up an integration without consent`() {
    recorder.isConsentGranted = false
    val integration = TestIntegration("a")
    host.register(integration)

    host.apply(mapOf("a" to "{}"))

    assertTrue(integration.configs.isEmpty())
  }

  @Test
  fun `sets up after a grant and tears down after a revoke`() {
    recorder.isConsentGranted = false
    val integration = TestIntegration("a")
    host.register(integration)
    host.apply(mapOf("a" to "{}"))

    recorder.isConsentGranted = true
    host.consentDidChange()
    assertEquals(1, integration.configs.size)

    recorder.isConsentGranted = false
    host.consentDidChange()
    assertEquals(1, integration.teardownCount)
  }

  @Test
  fun `true enables an integration with an empty config`() {
    assertEquals(mapOf("a" to "{}"), IntegrationHost.configs(mapOf("a" to true, "b" to false, "c" to null)))
  }

  @Test
  fun `an object enables an integration with the object as JSON with sorted keys`() {
    val configs = IntegrationHost.configs(
      mapOf("a" to mapOf("z" to "last", "b" to listOf("x", true), "m" to mapOf("y" to null, "d" to "first")))
    )

    assertEquals("""{"b":["x",true],"m":{"d":"first","y":null},"z":"last"}""", configs["a"])
  }

  @Test
  fun `leaves out the values that JSON cannot represent`() {
    val configs = IntegrationHost.configs(
      mapOf("a" to mapOf("fn" to Any(), "nan" to Double.NaN, "list" to listOf(Any(), "kept"), "ok" to "yes"))
    )

    assertEquals("""{"list":["kept"],"ok":"yes"}""", configs["a"])
  }

  @Test
  fun `no integrations object turns every integration off`() {
    assertEquals(emptyMap<String, String>(), IntegrationHost.configs(null))
  }

  /** JSON numbers can come back as `Long` or `Double`, so the tests compare whole numbers as `Long`. */
  private fun normalizeNumbers(config: Map<String, Any?>): Map<String, Any?> =
    config.mapValues { (_, value) ->
      if (value is Number) {
        value.toLong()
      } else {
        value
      }
    }
}
