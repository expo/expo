package host.exp.exponent.kernel

import host.exp.exponent.TestApplication
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class ExponentUrlsResolveTest {
  private fun manifest(iconUrl: String) =
    JSONObject("""{"id":"1","extra":{"scopeKey":"@a/b","expoClient":{"name":"App"}}}""").apply {
      getJSONObject("extra").getJSONObject("expoClient").put("iconUrl", iconUrl)
    }

  private fun resolvedIconUrl(iconUrl: String, manifestUrl: String) =
    ExponentUrls.resolveManifestIconUrl(manifest(iconUrl), manifestUrl)
      .getJSONObject("extra").getJSONObject("expoClient").getString("iconUrl")

  @Test
  fun resolvesARelativeIconUrlToAUrlThatCanBeFetched() {
    assertEquals("http://10.0.0.5:8081/assets/icon.png", resolvedIconUrl("assets/icon.png", "exp://10.0.0.5:8081"))
    assertEquals("https://abc.on.expo.app/assets/icon.png", resolvedIconUrl("assets/icon.png", "exps://abc.on.expo.app"))
    assertEquals("http://10.0.0.5:8081/assets/icon.png", resolvedIconUrl("assets/icon.png", "exp://10.0.0.5:8081/--/details?id=1"))
  }

  @Test
  fun encodesCharactersAUrlCannotHoldOnce() {
    assertEquals("http://10.0.0.5:8081/assets/%5Bapp%5D%20icon.png", resolvedIconUrl("assets/[app] icon.png", "exp://10.0.0.5:8081"))
    assertEquals("http://10.0.0.5:8081/assets/my%20icon.png", resolvedIconUrl("assets/my icon.png", "exp://10.0.0.5:8081"))
    assertEquals("http://10.0.0.5:8081/assets/my%20icon.png", resolvedIconUrl("assets/my%20icon.png", "exp://10.0.0.5:8081"))
  }

  @Test
  fun keepsTheServedManifestAndItsOtherFields() {
    val served = manifest("assets/icon.png")
    val resolved = ExponentUrls.resolveManifestIconUrl(served, "exp://10.0.0.5:8081")

    assertEquals("assets/icon.png", served.getJSONObject("extra").getJSONObject("expoClient").getString("iconUrl"))
    assertEquals("@a/b", resolved.getJSONObject("extra").getString("scopeKey"))
    assertEquals("App", resolved.getJSONObject("extra").getJSONObject("expoClient").getString("name"))
  }

  @Test
  fun leavesAbsoluteAndMissingIconUrlsAlone() {
    val absolute = manifest("https://example.com/icon.png?v=1")
    assertSame(absolute, ExponentUrls.resolveManifestIconUrl(absolute, "exp://10.0.0.5:8081"))
    val missing = JSONObject("""{"extra":{"expoClient":{"name":"App"}}}""")
    assertSame(missing, ExponentUrls.resolveManifestIconUrl(missing, "exp://10.0.0.5:8081"))
    val nullIcon = JSONObject("""{"extra":{"expoClient":{"iconUrl":null}}}""")
    assertSame(nullIcon, ExponentUrls.resolveManifestIconUrl(nullIcon, "exp://10.0.0.5:8081"))
  }
}
