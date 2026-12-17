// Copyright 2026-present 650 Industries. All rights reserved.
package versioned.host.exp.exponent.modules.api.webview

import android.webkit.WebViewClient
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.annotations.ReactProp
import com.reactnativecommunity.webview.RNCWebView
import com.reactnativecommunity.webview.RNCWebViewManager
import com.reactnativecommunity.webview.RNCWebViewWrapper
import com.reactnativecommunity.webview.events.TopLoadingErrorEvent
import host.exp.exponent.analytics.EXL
import host.exp.exponent.kernel.ExperienceKey
import java.security.MessageDigest
import java.util.WeakHashMap

@ReactModule(name = RNCWebViewManager.NAME)
class ScopedRNCWebViewManager(
  private val experienceKey: ExperienceKey,
  private val fileAccessPolicy: ScopedWebViewFileAccessPolicy
) : RNCWebViewManager() {
  // Tracks the raw JS `profile` prop before initial mount completes so arrival order between
  // `profile` and `incognito` cannot leave a stale non-incognito profile bound.
  private val requestedProfiles = WeakHashMap<RNCWebView, String?>()

  override fun createViewInstance(context: ThemedReactContext): RNCWebViewWrapper {
    val wrapper = super.createViewInstance(context)
    wrapper.webView.profile = profileNameFor(experienceKey.scopeKey, null, false)
    return wrapper
  }

  @ReactProp(name = "profile")
  override fun setProfile(view: RNCWebViewWrapper, value: String?) {
    val normalized = value?.takeIf { it.isNotEmpty() }
    if (!view.webView.isInitialPropsApplied) {
      requestedProfiles[view.webView] = normalized
    }
    val scopedName = profileNameFor(experienceKey.scopeKey, normalized, view.webView.isIncognito)
    super.setProfile(view, scopedName)
  }

  override fun onAfterUpdateTransaction(view: RNCWebViewWrapper) {
    val webView = view.webView
    if (!webView.isInitialPropsApplied) {
      val requested = requestedProfiles.remove(webView)
      webView.profile = profileNameFor(experienceKey.scopeKey, requested, webView.isIncognito)
    }
    super.onAfterUpdateTransaction(view)
  }

  override fun addEventEmitters(reactContext: ThemedReactContext, view: RNCWebViewWrapper) {
    view.webView.webViewClient = ScopedRNCWebViewClient(fileAccessPolicy)
  }

  @ReactProp(name = "newSource")
  override fun setNewSource(view: RNCWebViewWrapper, value: ReadableMap?) {
    if (value != null && value.hasKey("html") && value.hasKey("baseUrl")) {
      val baseUrl = value.getString("baseUrl")
      if (!fileAccessPolicy.isUrlAllowed(baseUrl)) {
        EXL.w(TAG, "Blocked WebView baseUrl outside project scope: $baseUrl")
        val sanitized = Arguments.createMap().apply {
          merge(value)
          putString("baseUrl", "")
        }
        super.setNewSource(view, sanitized)
        return
      }
    } else if (value != null && value.hasKey("uri")) {
      val uri = value.getString("uri")
      if (!fileAccessPolicy.isUrlAllowed(uri)) {
        EXL.w(TAG, "Blocked WebView uri outside project scope: $uri")
        val webView = view.webView
        val reactTag = RNCWebViewWrapper.getReactTagFromWebView(webView)
        if (reactTag != -1) {
          val eventData = Arguments.createMap().apply {
            putDouble("target", reactTag.toDouble())
            putString("url", uri ?: "")
            putBoolean("loading", false)
            putString("title", "")
            putBoolean("canGoBack", false)
            putBoolean("canGoForward", false)
            putDouble("code", WebViewClient.ERROR_FILE.toDouble())
            putString("description", "Access to file URL outside the project's storage scope is denied.")
          }
          val reactContext = webView.themedReactContext
          UIManagerHelper.getEventDispatcherForReactTag(reactContext, reactTag)?.dispatchEvent(
            TopLoadingErrorEvent(UIManagerHelper.getSurfaceId(webView), reactTag, eventData)
          )
        }
        super.setNewSource(view, null)
        return
      }
    }
    super.setNewSource(view, value)
  }

  override fun loadUrl(view: RNCWebViewWrapper, url: String) {
    if (!fileAccessPolicy.isUrlAllowed(url)) {
      EXL.w(TAG, "Blocked WebView loadUrl outside project scope: $url")
      return
    }
    super.loadUrl(view, url)
  }

  companion object {
    private const val TAG = "ScopedRNCWebViewManager"

    fun profileNameFor(scopeKey: String, requestedProfile: String?, isIncognito: Boolean): String {
      val scopeHash = sha256Hex(scopeKey)
      if (isIncognito) {
        return "expo-go-$scopeHash:incognito"
      }
      if (!requestedProfile.isNullOrEmpty()) {
        return "expo-go-$scopeHash:p:${sha256Hex(requestedProfile)}"
      }
      return "expo-go-$scopeHash"
    }

    private fun sha256Hex(value: String): String {
      val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
      return digest.joinToString("") { "%02x".format(it) }
    }
  }
}
