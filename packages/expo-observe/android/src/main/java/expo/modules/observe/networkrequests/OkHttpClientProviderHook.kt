// Copyright 2025-present 650 Industries. All rights reserved.

package expo.modules.observe.networkrequests

import android.util.Log
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import expo.modules.observe.shared.TAG
import expo.modules.observe.shared.networkrequests.NetworkRequestEventListener
import expo.modules.observe.shared.networkrequests.NetworkRequestInterceptor
import okhttp3.EventListener
import okhttp3.OkHttpClient

/**
 * Installs `NetworkRequestInterceptor` into React Native's networking client so RN's `fetch` and
 * `XMLHttpRequest` flow through it automatically. App-owned `OkHttpClient` instances need a
 * one-line manual `addInterceptor(NetworkRequestInterceptor.instance)` to opt in.
 *
 * **Install timing.** `OkHttpClientProvider.getOkHttpClient()` lazily caches its client on first
 * use. The factory we set here is only consulted on that first creation; if RN's networking layer
 * (or another package) already triggered creation before this hook runs, we miss everything that
 * client touches. We can't fix that without bytecode rewriting - Datadog hit the same constraint
 * in production (DataDog/dd-sdk-android#513). We log a warning if we detect we landed too late
 * so engineers see it in logcat; the workaround is to install another hook earlier.
 */
internal object OkHttpClientProviderHook {
  @Volatile
  private var installed = false

  fun installIfNeeded() {
    if (installed) {
      return
    }
    installed = true

    if (isClientAlreadyCached()) {
      Log.w(
        TAG,
        "OkHttpClientProvider.client was already created before expo-observe could install its" +
          " factory. Network requests that went through the existing client won't be observed." +
          " Either move expo-observe earlier in your initialization or add" +
          " NetworkRequestInterceptor.instance to your custom OkHttp client manually."
      )
    }

    val appFactory = try {
      existingFactory()
    } catch (e: Throwable) {
      Log.w(
        TAG,
        "expo-observe did not install its OkHttp factory because it could not read" +
          " OkHttpClientProvider.factory, so it cannot tell if the app already set one." +
          " React Native network requests won't be observed. Add" +
          " NetworkRequestInterceptor.instance to your OkHttp client manually.",
        e
      )
      return
    }

    OkHttpClientProvider.setOkHttpClientFactory(object : OkHttpClientFactory {
      override fun createNewNetworkModuleClient(): OkHttpClient {
        val appClient = appFactory?.createNewNetworkModuleClient()
          ?: return OkHttpClientProvider.createClientBuilder()
            .addInterceptor(NetworkRequestInterceptor.instance)
            .eventListenerFactory(NetworkRequestEventListener.factory)
            .build()
        // The app's client keeps its settings, for example certificate pinning. A client has one
        // event listener per call, so ours applies only to the calls the app does not listen to.
        val appEventListenerFactory = appClient.eventListenerFactory
        return appClient.newBuilder()
          .addInterceptor(NetworkRequestInterceptor.instance)
          .eventListenerFactory(
            EventListener.Factory { call ->
              appEventListenerFactory.create(call).takeUnless { it === EventListener.NONE }
                ?: NetworkRequestEventListener()
            }
          )
          .build()
      }
    })
  }

  /**
   * The factory that the app set before this hook, or `null`. `OkHttpClientProvider.factory` is
   * `internal`, so we reach it via reflection. Throws when the field cannot be read.
   */
  private fun existingFactory(): OkHttpClientFactory? {
    val field = OkHttpClientProvider::class.java.getDeclaredField("factory").apply { isAccessible = true }
    return field.get(OkHttpClientProvider) as OkHttpClientFactory?
  }

  /**
   * `OkHttpClientProvider.client` is `internal`, so we reach it via reflection. Failures are
   * benign - if the field is no longer present or the access is denied, we assume the client
   * hasn't been cached and skip the warning. Worst case the warning is silent in a future RN
   * version; the factory installation itself is unaffected.
   */
  private fun isClientAlreadyCached(): Boolean = try {
    val providerClass = OkHttpClientProvider::class.java
    val field = providerClass.getDeclaredField("client").apply { isAccessible = true }
    field.get(OkHttpClientProvider) != null
  } catch (_: Throwable) {
    false
  }

  internal fun resetForTesting() {
    installed = false
  }
}
