package expo.modules.video.cache;

import android.content.Context
import android.webkit.CookieManager
import androidx.core.net.toUri
import androidx.test.core.app.ApplicationProvider
import expo.modules.video.buildCacheRequestHeaders
import expo.modules.video.records.VideoSource
import io.mockk.Runs
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.unmockkStatic
import org.junit.After
import org.junit.Assert.assertNotEquals
import org.junit.Before
import org.junit.Test;
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class CacheVariantIndexTest {


  lateinit var cookieManager: CookieManager
  val videoSourceUrl = "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
  val videoSegmentUrl = "https://test-streams.mux.dev/x36xhzz/url_8/url_592/193039199_mp4_h264_aac_fhd_7.ts"

  val requestHeaders = mapOf(
    "test-header-item1" to "value1", "test-header-item2" to "value2"
  )

  val requestHeadersWithCookie = requestHeaders.toMutableMap().apply {
    this["cookie"] = "wv-auth-id=abc123;from=source"
  }

  val context: Context = ApplicationProvider.getApplicationContext()

  @Before
  fun setup() {

    cookieManager = mockk<CookieManager>()

    mockkStatic(CookieManager::class)

    every {
      CookieManager.getInstance()
    } returns cookieManager

    every {
      cookieManager.getCookie(any())
    } returns "from=cookieManager; token=xyz456"

    every {
      cookieManager.setCookie(any(), any())
    } just Runs

  }

  @After
  fun tearDown() {
    unmockkStatic(CookieManager::class)
  }


  @Test
  fun `cookie separates video source storage keys`() {
    // source without cookie in the header
    val videoSourceNoCookie = VideoSource(uri = videoSourceUrl.toUri(), headers = requestHeaders)
    val cacheHeadersForNoCookie = buildCacheRequestHeaders(
      videoSourceNoCookie.uri, videoSourceNoCookie.headers!!
    )
    val keyForNoCookie = CacheVariantIndex.storageKeyResult(
      context, videoSourceNoCookie.uri.toString(), cacheHeadersForNoCookie
    )

    // source with cookie in the header
    val videoSourceWithCookie = VideoSource(
      uri = videoSourceUrl.toUri(),
      headers = requestHeadersWithCookie
    )
    val cacheHeadersForWithCookie = buildCacheRequestHeaders(
      videoSourceWithCookie.uri,
      videoSourceWithCookie.headers!!
    )
    val keyForWithCookie = CacheVariantIndex.storageKeyResult(
      context,
      videoSourceWithCookie.uri.toString(),
      cacheHeadersForWithCookie
    )

    assertNotEquals(keyForNoCookie, keyForWithCookie)
  }


  @Test
  fun `cookie separates source and segment cache keys`() {
    // source without cookie in the header
    val videoSourceNoCookie = VideoSource(uri = videoSourceUrl.toUri(), headers = requestHeaders)
    val cacheHeadersForNoCookie = buildCacheRequestHeaders(
      videoSourceNoCookie.uri,
      videoSourceNoCookie.headers!!
    )
    val keyForNoCookie = CacheVariantIndex.storageKey(
      context,
      videoSourceNoCookie.uri.toString(),
      cacheHeadersForNoCookie
    )


    // segment with cookie in the header
    val segmentSourceWithCookie = VideoSource(
      uri = videoSegmentUrl.toUri(),
      headers = requestHeadersWithCookie
    )
    val cacheHeadersForWithCookie = buildCacheRequestHeaders(
      segmentSourceWithCookie.uri,
      segmentSourceWithCookie.headers!!
    )
    val keyForWithCookie = CacheVariantIndex.storageKey(
      context,
      segmentSourceWithCookie.uri.toString(),
      cacheHeadersForWithCookie
    )
    assertNotEquals(keyForNoCookie, keyForWithCookie)

  }

}