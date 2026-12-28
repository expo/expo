// Copyright 2026-present 650 Industries. All rights reserved.
package versioned.host.exp.exponent.modules.api.webview

import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import com.reactnativecommunity.webview.RNCWebViewClient
import host.exp.exponent.analytics.EXL
import java.io.ByteArrayInputStream

class ScopedRNCWebViewClient(
  private val fileAccessPolicy: ScopedWebViewFileAccessPolicy
) : RNCWebViewClient() {
  override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
    val url = request.url?.toString()
    if (!fileAccessPolicy.isUrlAllowed(url)) {
      EXL.w(TAG, "Blocked WebView resource request outside project scope: $url")
      return WebResourceResponse(
        "text/plain",
        "utf-8",
        403,
        "Forbidden",
        emptyMap(),
        ByteArrayInputStream(ByteArray(0))
      )
    }
    return super.shouldInterceptRequest(view, request)
  }

  override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
    if (!fileAccessPolicy.isUrlAllowed(url)) {
      EXL.w(TAG, "Blocked WebView navigation outside project scope: $url")
      ScopedRNCWebViewManager.dispatchBlockedFileError(view, url)
      return true
    }
    return super.shouldOverrideUrlLoading(view, url)
  }

  companion object {
    private const val TAG = "ScopedRNCWebViewClient"
  }
}
