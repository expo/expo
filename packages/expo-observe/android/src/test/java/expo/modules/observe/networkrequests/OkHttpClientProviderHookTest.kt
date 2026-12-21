package expo.modules.observe.networkrequests

import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.observe.shared.networkrequests.NetworkRequestEventListener
import expo.modules.observe.shared.networkrequests.NetworkRequestInterceptor
import okhttp3.CertificatePinner
import okhttp3.EventListener
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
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

  @Test
  fun `adds the event listener when the app client has none`() {
    OkHttpClientProvider.setOkHttpClientFactory { OkHttpClient.Builder().build() }

    OkHttpClientProviderHook.installIfNeeded()

    val client = OkHttpClientProvider.createClient()
    val call = client.newCall(Request.Builder().url("https://expo.dev").build())
    assertTrue(client.eventListenerFactory.create(call) is NetworkRequestEventListener)
  }

  @Test
  fun `keeps the event listener of the app client`() {
    val appListener = object : EventListener() {}
    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClient.Builder().eventListener(appListener).build()
    }

    OkHttpClientProviderHook.installIfNeeded()

    val client = OkHttpClientProvider.createClient()
    val call = client.newCall(Request.Builder().url("https://expo.dev").build())
    assertSame(appListener, client.eventListenerFactory.create(call))
  }
}
