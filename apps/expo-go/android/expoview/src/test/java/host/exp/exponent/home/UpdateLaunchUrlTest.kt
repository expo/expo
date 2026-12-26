package host.exp.exponent.home

import host.exp.exponent.TestApplication
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class UpdateLaunchUrlTest {
  @Test
  fun keepsPermalinksOnEasUpdateHosts() {
    assertEquals("exp://u.expo.dev/update/abc", updateLaunchUrl("https://u.expo.dev/update/abc"))
    assertEquals("exp://staging-u.expo.dev/update/abc", updateLaunchUrl("https://staging-u.expo.dev/update/abc"))
  }

  @Test
  fun opensProxiedUpdatesOnTheEasUpdateHost() {
    assertEquals("exp://u.expo.dev/update/abc", updateLaunchUrl("https://updates.example.com/update/abc"))
    assertEquals("exp://u.expo.dev/update/abc", updateLaunchUrl("https://updates.example.com:8443/update/abc"))
  }
}
