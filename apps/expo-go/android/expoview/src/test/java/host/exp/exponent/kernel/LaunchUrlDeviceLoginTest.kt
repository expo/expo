package host.exp.exponent.kernel

import android.net.Uri
import host.exp.exponent.TestApplication
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = TestApplication::class)
class LaunchUrlDeviceLoginTest {
  @Test
  fun parsesTheThreeParams() {
    val uri = Uri.parse("exp://10.0.0.5:8081/?__expo_device_code=abc&__expo_device_match=42&__expo_device_client=expo-go")

    assertEquals(LaunchUrlDeviceLoginRequest(deviceCode = "abc", matchValue = "42"), LaunchUrlDeviceLoginRequest.parse(uri))
  }

  @Test
  fun rejectsAMissingOrEmptyParamAndAnotherClient() {
    val rejected = listOf(
      "exp://10.0.0.5:8081/",
      "exp://10.0.0.5:8081/?__expo_device_code=abc&__expo_device_client=expo-go",
      "exp://10.0.0.5:8081/?__expo_device_code=abc&__expo_device_match=42",
      "exp://10.0.0.5:8081/?__expo_device_code=&__expo_device_match=42&__expo_device_client=expo-go",
      "exp://10.0.0.5:8081/?__expo_device_code=abc&__expo_device_match=42&__expo_device_client=expo-cli",
      "mailto:someone@example.com"
    )

    rejected.forEach { assertNull(it, LaunchUrlDeviceLoginRequest.parse(Uri.parse(it))) }
  }
}
