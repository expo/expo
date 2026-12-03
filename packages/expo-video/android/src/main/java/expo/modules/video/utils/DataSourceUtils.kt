package expo.modules.video

import android.content.Context
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.webkit.CookieManager
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.util.Util
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import expo.modules.kotlin.devtools.toSingleMap
import expo.modules.video.cache.CachePolicy
import expo.modules.video.cache.CacheVariantIndex
import expo.modules.video.cache.ExpoVideoCacheKeyFactory
import expo.modules.video.records.VideoSource
import expo.modules.video.managers.VideoManager
import expo.modules.video.utils.VideoSourceCookieJar
import okhttp3.CookieJar
import okhttp3.Headers.Companion.toHeaders
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.ForwardingSource
import okio.buffer
import java.util.concurrent.ConcurrentHashMap

@OptIn(UnstableApi::class)
fun buildBaseDataSourceFactory(
  context: Context,
  videoSource: VideoSource,
  cacheStorageKey: String? = null,
  videoSourceCookieJar: CookieJar
): DataSource.Factory {
  return if (videoSource.uri?.scheme?.startsWith("http") == true) {
    buildOkHttpDataSourceFactory(context, videoSource, cacheStorageKey, videoSourceCookieJar)
  } else {
    DefaultDataSource.Factory(context)
  }
}

@OptIn(UnstableApi::class)
fun buildOkHttpDataSourceFactory(
  context: Context,
  videoSource: VideoSource,
  cacheStorageKey: String? = null,
  videoSourceCookieJar: CookieJar = CookieJar.NO_COOKIES
): OkHttpDataSource.Factory {
  val clientBuilder = OkHttpClient.Builder()
  if (videoSource.useCaching) {
    clientBuilder.addNetworkInterceptor(buildCacheVariantRecorder(context, videoSource, cacheStorageKey))
  }
  // add a cookieJar for client to store set-cookie from server
  // used on later requests of the same asset.
  val client = clientBuilder.cookieJar(videoSourceCookieJar).build()

  // If the application name has ANY non-ASCII characters, we need to strip them out. This is because using non-ASCII characters
  // in the User-Agent header can cause issues with getting the media to play.
  val applicationName = getApplicationName(context).filter { it.code in 0..127 }

  val defaultUserAgent = Util.getUserAgent(context, applicationName)

  return OkHttpDataSource.Factory(client).apply {
    val headers = videoSource.headers
    headers?.takeIf { it.isNotEmpty() }?.let {
      setDefaultRequestProperties(it)
    }
    val userAgent = headers?.get("User-Agent") ?: defaultUserAgent
    setUserAgent(userAgent)
  }
}

@OptIn(UnstableApi::class)
fun buildCacheDataSourceFactory(
  context: Context,
  videoSource: VideoSource,
  videoSourceCookieJar: CookieJar
): DataSource.Factory {
  val requestHeaders = videoSource.headers ?: emptyMap()
  val cacheRequestHeaders = buildCacheRequestHeaders(videoSource.uri, requestHeaders)
  val sourceUrl = videoSource.uri?.toString()
  val storageKeyResult = sourceUrl?.let { CacheVariantIndex.storageKeyResult(context, it, cacheRequestHeaders) }
  val storageKey = storageKeyResult?.storageKey
  if (storageKeyResult?.cacheable == false) {
    // Non-cacheable URL (e.g. `Vary: *`): bypass the cache so leftover byte spans
    // an active player locked from eviction are never read, including offline.
    if (sourceUrl != null && storageKey != null) {
      evictCacheEntry(sourceUrl, storageKey)
    }
    return buildBaseDataSourceFactory(context, videoSource, storageKey, videoSourceCookieJar)
  }
  if (storageKeyResult?.canReadFromCache != true) {
    if (sourceUrl != null && storageKey != null) {
      evictCacheEntry(sourceUrl, storageKey)
    }
  }
  return CacheDataSource.Factory().apply {
    setCache(VideoManager.cache.instance)
    setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
    setCacheKeyFactory(ExpoVideoCacheKeyFactory(context, cacheRequestHeaders, sourceUrl, storageKey))
    setUpstreamDataSourceFactory(buildBaseDataSourceFactory(context, videoSource, storageKey, videoSourceCookieJar))
  }
}

@OptIn(UnstableApi::class)
private fun buildCacheVariantRecorder(
  context: Context,
  videoSource: VideoSource,
  cacheStorageKey: String?
): Interceptor {
  // Captured once: the original `videoSource.uri` is what later cache reads
  // key against, even if the network response was reached through redirects.
  // `Vary` is intentionally read from the terminal response seen by Media3.
  val sourceUrl = videoSource.uri?.toString()
  val requestHeaders = videoSource.headers ?: emptyMap()
  // Media3's `CacheDataSource` issues many partial/range requests for a single
  // video, all sharing the same URL and response headers. The variant only
  // needs to be recorded once per storage key; tracking the keys we've already
  // recorded avoids a full load+rewrite of the variants file (under lock) on
  // every chunk during playback.
  val recordedKeys = ConcurrentHashMap.newKeySet<String>()
  return Interceptor { chain ->
    val response = chain.proceed(chain.request())
    if (sourceUrl != null) {
      val responseHeaders = response.headers
        .toMultimap()
        .mapValues { it.value.joinToString(separator = ",") }
      val policy = CachePolicy.evaluate(responseHeaders, response.code)
      val storageKey = cacheStorageKey ?: CacheVariantIndex.storageKey(context, sourceUrl, requestHeaders)

      if (recordedKeys.add(storageKey)) {
        CacheVariantIndex.recordVariant(context, sourceUrl, storageKey, requestHeaders, policy)
      }
      if (!policy.isCacheable) {
        // Best-effort reclaim of any partial bytes Media3 wrote under this key;
        // the recorded marker is the durable guard if locked spans can't be freed.
        evictCacheEntry(sourceUrl, storageKey)
        return@Interceptor response.evictAfterClose {
          evictCacheEntry(sourceUrl, storageKey)
        }
      }
    }
    response
  }
}

@OptIn(UnstableApi::class)
private fun Response.evictAfterClose(onClose: () -> Unit): Response {
  val originalBody = body
    ?: return this
  val wrappedSource = object : ForwardingSource(originalBody.source()) {
    private var fired = false
    override fun close() {
      try {
        super.close()
      } finally {
        if (!fired) {
          fired = true
          onClose()
        }
      }
    }
  }
  return newBuilder()
    .body(wrappedSource.buffer().asResponseBody(originalBody.contentType(), originalBody.contentLength()))
    .build()
}

@OptIn(UnstableApi::class)
private fun evictCacheEntry(url: String, storageKey: String) {
  val cacheKey = if (storageKey.isEmpty()) {
    url
  } else {
    "$url#$storageKey"
  }
  try {
    VideoManager.cache.instance.removeResource(cacheKey)
  } catch (e: Exception) {
    // Cache may be released or the key may not exist yet; either way nothing to evict.
  }
}

@OptIn(UnstableApi::class)
fun buildMediaSourceFactory(
  context: Context,
  dataSourceFactory: DataSource.Factory,
  fallbackOnTransportError: Boolean = false
): MediaSource.Factory {
  val factory = DefaultMediaSourceFactory(context).setDataSourceFactory(dataSourceFactory)
  if (fallbackOnTransportError) {
    factory.setLoadErrorHandlingPolicy(TransportFallbackLoadErrorHandlingPolicy())
  }
  return factory
}

@OptIn(UnstableApi::class)
fun buildExpoVideoMediaSource(
  context: Context,
  videoSource: VideoSource
): MediaSource {
  val videoSourceCookieJar = if (hasExplicitCookieHeader(videoSource.headers)) {
    CookieJar.NO_COOKIES
  } else {
    VideoSourceCookieJar()
  }
  val dataSourceFactory = if (videoSource.useCaching) {
    buildCacheDataSourceFactory(context, videoSource, videoSourceCookieJar)
  } else {
    buildBaseDataSourceFactory(context, videoSource, null, videoSourceCookieJar)
  }
  // With caching on, some renditions may be servable from the cache while the network is gone.
  // Let a rendition that cannot be reached fall back to another one instead of failing playback.
  val mediaSourceFactory = buildMediaSourceFactory(
    context,
    dataSourceFactory,
    fallbackOnTransportError = videoSource.useCaching
  )
  val mediaItem = videoSource.toMediaItem(context)
  return mediaSourceFactory.createMediaSource(mediaItem)
}

private fun getApplicationName(context: Context): String {
  val applicationInfo: ApplicationInfo = context.applicationInfo
  val stringId = applicationInfo.labelRes
  return if (stringId == 0) {
    applicationInfo.nonLocalizedLabel.toString()
  } else {
    context.getString(stringId)
  }
}

private fun hasExplicitCookieHeader(sourceHeaders: Map<String, String>?): Boolean {
  return sourceHeaders?.toHeaders()?.get("cookie") != null
}

fun buildCacheRequestHeaders(
  uri: Uri?,
  requestHeaders: Map<String, String>,
): Map<String, String> {
  // skip copy cookie from CookieManager if source has cookie in header
  if (uri == null || hasExplicitCookieHeader(requestHeaders)) {
    return requestHeaders
  }
  val cacheRequestHeaders = requestHeaders.toHeaders().newBuilder()
  try {
    val cookieFromManager = CookieManager.getInstance().getCookie(uri.toString())
    cacheRequestHeaders.add("cookie", cookieFromManager)
  } catch (e: Exception) {
    // Fail silently
  }
  return cacheRequestHeaders
    .build()
    .toMultimap()
    .mapValues { it.value.joinToString(separator = ",") }
}