// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.kotlin.devtools

import com.facebook.react.common.annotations.UnstableReactNativeAPI
import com.facebook.react.modules.network.InspectorNetworkReporter
import okhttp3.Call
import okhttp3.Headers
import okhttp3.Interceptor
import okhttp3.MediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okhttp3.ResponseBody
import okio.Buffer
import okio.BufferedSource
import okio.ForwardingSource
import okio.Source
import okio.buffer
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * The React Native DevTools request id of an OkHttp request, set as a request tag. An id created
 * from JS with `__NETWORK_REPORTER__.createDevToolsRequestId()` makes DevTools show that JS call
 * stack as the request's initiator.
 */
class DevToolsRequestId(val value: String)

/**
 * An OkHttp application interceptor that reports each request to React Native's core network
 * reporter (`InspectorNetworkReporter`), which backs the React Native DevTools Network panel and
 * the Web Performance APIs. For networking stacks that bypass React Native's `NetworkingModule`.
 *
 * Add it with [addExpoNetworkReporter], which also reports each redirect a request follows. A
 * redirect served from the HTTP cache is not reported, so DevTools shows the redirect after it as
 * the response to the request before it.
 *
 * A request tagged with [DevToolsRequestId] is reported under that id. Requests reported here are
 * skipped by Expo's network inspector, so they reach DevTools once.
 */
class ExpoNetworkReporter internal constructor(
  private val sink: Sink
) : Interceptor {
  constructor() : this(InspectorSink)

  private val pendingRedirects = ConcurrentHashMap<String, Response>()

  internal val redirectInterceptor = Interceptor { chain ->
    val request = chain.request()
    val requestId = request.tag(DevToolsRequestId::class.java)?.value
    if (requestId == null || !isReported(request)) {
      return@Interceptor chain.proceed(request)
    }
    pendingRedirects.remove(requestId)?.let { redirectResponse ->
      sink.willFollowRedirect(requestId, request, redirectResponse)
    }
    val response = chain.proceed(request)
    if (response.isRedirect) {
      pendingRedirects[requestId] = response
    }
    response
  }

  override fun intercept(chain: Interceptor.Chain): Response {
    val requestId = chain.request().tag(DevToolsRequestId::class.java)?.value ?: UUID.randomUUID().toString()
    val request = chain.request().newBuilder()
      .tag(Reported::class.java, Reported)
      .tag(DevToolsRequestId::class.java, DevToolsRequestId(requestId))
      .build()

    sink.willSendRequest(requestId, request)
    val response = try {
      chain.proceed(request)
    } catch (e: IOException) {
      sink.didFailLoading(requestId, cancelled = chain.call().isCanceled())
      throw e
    } finally {
      pendingRedirects.remove(requestId)
    }
    sink.didReceiveResponse(requestId, response)

    val body = response.body
    if (body == null || body.contentLength() == 0L) {
      sink.didFinishLoading(requestId, encodedDataLength = 0, body = null)
      return response
    }
    return response.newBuilder()
      .body(ReportingResponseBody(body, requestId, sink, chain.call()))
      .build()
  }

  /**
   * The calls into `InspectorNetworkReporter`, so tests can record them without React Native's
   * native library.
   */
  internal interface Sink {
    fun willSendRequest(requestId: String, request: Request)
    fun willFollowRedirect(requestId: String, request: Request, redirectResponse: Response)
    fun didReceiveResponse(requestId: String, response: Response)
    fun didReceiveData(requestId: String, dataLength: Int)
    fun didFinishLoading(requestId: String, encodedDataLength: Long, body: StoredBody?)
    fun didFailLoading(requestId: String, cancelled: Boolean)

    /** Whether to keep response bodies for the Network panel. */
    val storesResponseBodies: Boolean
  }

  /** A response body kept for the Network panel, as text or as base64. */
  internal class StoredBody(val data: String, val base64Encoded: Boolean)

  private object Reported

  @OptIn(UnstableReactNativeAPI::class)
  private object InspectorSink : Sink {
    override fun willSendRequest(requestId: String, request: Request) {
      val headers = request.headers.toMap()
      InspectorNetworkReporter.reportRequestStart(
        requestId,
        request.url.toString(),
        request.method,
        headers,
        requestBodyPreview(request.body),
        0
      )
      InspectorNetworkReporter.reportConnectionTiming(requestId, headers)
    }

    override fun willFollowRedirect(requestId: String, request: Request, redirectResponse: Response) {
      val headers = request.headers.toMap()
      InspectorNetworkReporter.reportRequestStart(
        requestId,
        request.url.toString(),
        request.method,
        headers,
        requestBodyPreview(request.body),
        0,
        redirectResponse.request.url.toString(),
        redirectResponse.code,
        redirectResponse.headers.toMap()
      )
      InspectorNetworkReporter.reportConnectionTiming(requestId, headers)
    }

    override fun didReceiveResponse(requestId: String, response: Response) {
      InspectorNetworkReporter.reportResponseStart(
        requestId,
        response.request.url.toString(),
        response.code,
        response.headers.toMap(),
        response.body?.contentLength() ?: -1
      )
    }

    override fun didReceiveData(requestId: String, dataLength: Int) {
      if (InspectorNetworkReporter.isDebuggingEnabled()) {
        InspectorNetworkReporter.reportDataReceivedImpl(requestId, dataLength)
      }
    }

    override fun didFinishLoading(requestId: String, encodedDataLength: Long, body: StoredBody?) {
      if (body != null) {
        InspectorNetworkReporter.maybeStoreResponseBody(requestId, body.data, body.base64Encoded)
      }
      InspectorNetworkReporter.reportResponseEnd(requestId, encodedDataLength)
    }

    override fun didFailLoading(requestId: String, cancelled: Boolean) {
      InspectorNetworkReporter.reportRequestFailed(requestId, cancelled)
    }

    override val storesResponseBodies: Boolean
      get() = InspectorNetworkReporter.isDebuggingEnabled()
  }

  companion object {
    /** The largest response or request body kept for the Network panel, in bytes. */
    const val MAX_BODY_SIZE = 1_048_576L

    /** Whether [request] is reported by an [ExpoNetworkReporter] in its client. */
    fun isReported(request: Request): Boolean = request.tag(Reported::class.java) != null

    internal fun isTextContentType(mediaType: MediaType?): Boolean {
      if (mediaType == null) {
        return false
      }
      if (mediaType.type == "text") {
        return true
      }
      return mediaType.type == "application" && (
        mediaType.subtype in textApplicationSubtypes || mediaType.subtype.endsWith("+json") || mediaType.subtype.endsWith("+xml")
        )
    }

    private val textApplicationSubtypes = setOf("json", "xml", "javascript", "x-www-form-urlencoded")

    private fun Headers.toMap(): Map<String, String> {
      val map = mutableMapOf<String, String>()
      for (index in 0 until size) {
        val name = name(index)
        val previous = map[name]
        map[name] = if (previous == null) {
          value(index)
        } else {
          "$previous, ${value(index)}"
        }
      }
      return map
    }

    internal fun requestBodyPreview(body: RequestBody?): String {
      if (body == null || body.isOneShot() || body.isDuplex()) {
        return ""
      }
      return try {
        val length = body.contentLength()
        if (length < 0 || length > MAX_BODY_SIZE || !isTextContentType(body.contentType())) {
          ""
        } else {
          Buffer().also(body::writeTo).readUtf8()
        }
      } catch (e: IOException) {
        ""
      }
    }
  }
}

/**
 * Adds an [ExpoNetworkReporter] to this client at [index] among its application interceptors,
 * along with the network interceptor that reports the redirects its requests follow.
 */
fun OkHttpClient.Builder.addExpoNetworkReporter(index: Int = interceptors().size): OkHttpClient.Builder =
  addExpoNetworkReporter(ExpoNetworkReporter(), index)

internal fun OkHttpClient.Builder.addExpoNetworkReporter(
  reporter: ExpoNetworkReporter,
  index: Int = interceptors().size
): OkHttpClient.Builder {
  interceptors().add(index, reporter)
  return addNetworkInterceptor(reporter.redirectInterceptor)
}

/**
 * Reports the bytes read from a response body, and its end once the body is exhausted or closed.
 */
private class ReportingResponseBody(
  private val delegate: ResponseBody,
  private val requestId: String,
  private val sink: ExpoNetworkReporter.Sink,
  private val call: Call
) : ResponseBody() {
  private val source = ReportingSource(delegate.source()).buffer()

  override fun contentType(): MediaType? = delegate.contentType()

  override fun contentLength(): Long = delegate.contentLength()

  override fun source(): BufferedSource = source

  private inner class ReportingSource(source: Source) : ForwardingSource(source) {
    private var bytesRead = 0L
    private var finished = false
    private val stored = Buffer()
    private var storedExceedsLimit = !sink.storesResponseBodies

    override fun read(buffer: Buffer, byteCount: Long): Long {
      val read = try {
        super.read(buffer, byteCount)
      } catch (e: IOException) {
        fail(cancelled = call.isCanceled())
        throw e
      }
      if (read == -1L) {
        finish()
        return read
      }
      bytesRead += read
      sink.didReceiveData(requestId, read.toInt())
      if (!storedExceedsLimit) {
        if (stored.size + read <= ExpoNetworkReporter.MAX_BODY_SIZE) {
          buffer.copyTo(stored, buffer.size - read, read)
        } else {
          storedExceedsLimit = true
          stored.clear()
        }
      }
      return read
    }

    override fun close() {
      if (call.isCanceled()) {
        fail(cancelled = true)
      } else {
        finish()
      }
      super.close()
    }

    private fun finish() {
      if (finished) {
        return
      }
      finished = true
      val body = if (storedExceedsLimit || stored.size == 0L) {
        null
      } else if (ExpoNetworkReporter.isTextContentType(this@ReportingResponseBody.delegate.contentType())) {
        ExpoNetworkReporter.StoredBody(stored.readUtf8(), base64Encoded = false)
      } else {
        ExpoNetworkReporter.StoredBody(stored.readByteString().base64(), base64Encoded = true)
      }
      sink.didFinishLoading(requestId, bytesRead, body)
    }

    private fun fail(cancelled: Boolean) {
      if (finished) {
        return
      }
      finished = true
      stored.clear()
      sink.didFailLoading(requestId, cancelled)
    }
  }
}
