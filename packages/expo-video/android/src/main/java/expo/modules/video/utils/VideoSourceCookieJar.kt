package expo.modules.video.utils

import android.webkit.CookieManager
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import kotlin.text.split

internal class VideoSourceCookieJar : CookieJar {

  private val cookieStore = mutableListOf<Cookie>()

  private fun getCookieManager(): CookieManager {
    return CookieManager.getInstance()
  }

  private fun removeExpiredCookieInStore() {
    cookieStore.removeAll {
      it.expiresAt <= System.currentTimeMillis()
    }
  }

  private fun loadFromManagerForRequest(url: HttpUrl): List<Cookie> {
    val cookieString = getCookieManager().getCookie(url.toString())
      ?: return emptyList()
    return cookieString.split(";").mapNotNull { item ->
      val index = item.indexOf('=')
      if (index <= 0) return@mapNotNull null

      val name = item.substring(0, index).trim()
      val value = item.substring(index + 1).trim()

      if (name.isEmpty()) return@mapNotNull null

      // cookies in CookieManager as host-only cookies for the source host, with path /.
      Cookie.Builder()
        .name(name)
        .value(value)
        .hostOnlyDomain(url.host)
        .path("/")
        .build()
    }
  }

  override fun loadForRequest(url: HttpUrl): List<Cookie> {
    // The CookieManager handles removing expired cookies automatically
    removeExpiredCookieInStore()
    val cookiesFromManager = loadFromManagerForRequest(url)
    val result = (cookieStore + cookiesFromManager).filter {
      it.matches(url)
    }

    return result
  }

  override fun saveFromResponse(
    url: HttpUrl,
    cookies: List<Cookie>
  ) {
    removeExpiredCookieInStore()
    for (cookie in cookies) {
      // replace old cookie which has same name, domain and path with latest one
      cookieStore.removeAll {
        it.name == cookie.name &&
          it.domain == cookie.domain &&
          it.path == cookie.path
      }
      // intential only write to store rather than store and CookieManager
      if (cookie.expiresAt > System.currentTimeMillis()) {
        cookieStore.add(cookie)
      }
    }
  }

}