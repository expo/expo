package expo.modules.observe.networkrequests

import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.observe.shared.networkrequests.NetworkRequestInterceptor
import okhttp3.CertificatePinner
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class OkHttpClientProviderHookTest {
  @After
  fun tearDown() {
    OkHttpClientProvider.setOkHttpClientFactory(null)
    OkHttpClientProviderHook.resetForTesting()
  }

  @Test
  fun `keeps the client of a factory that the app set first`() {
    val pinner = CertificatePinner.Builder()
      .add("expo.dev", "sha256/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
      .build()
    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClient.Builder().certificatePinner(pinner).build()
    }

    OkHttpClientProviderHook.installIfNeeded()

    val client = OkHttpClientProvider.createClient()
    assertEquals(pinner.pins, client.certificatePinner.pins)
    assertTrue(client.interceptors.contains(NetworkRequestInterceptor.instance))
  }
}
