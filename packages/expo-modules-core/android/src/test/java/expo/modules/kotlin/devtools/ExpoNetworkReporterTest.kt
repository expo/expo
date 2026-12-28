// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.kotlin.devtools

import com.google.common.truth.Truth
import okhttp3.Cache
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okio.BufferedSink
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException
import java.util.concurrent.TimeUnit

private class RecordingSink : ExpoNetworkReporter.Sink {
  val events = mutableListOf<String>()
  var storedBody: ExpoNetworkReporter.StoredBody? = null

  override fun willSendRequest(requestId: String, request: Request) {
    events.add("start $requestId ${request.method} ${request.url}")
  }

  override fun willFollowRedirect(requestId: String, request: Request, redirectResponse: Response) {
    events.add("redirect $requestId ${request.method} ${request.url} from ${redirectResponse.code} ${redirectResponse.request.url}")
  }

  override fun didReceiveResponse(requestId: String, response: Response) {
    events.add("response $requestId ${response.code}")
  }

  override fun didReceiveData(requestId: String, dataLength: Int) {
    events.add("data $requestId $dataLength")
  }

  override fun didFinishLoading(requestId: String, encodedDataLength: Long, body: ExpoNetworkReporter.StoredBody?) {
    storedBody = body
    events.add("end $requestId $encodedDataLength")
  }

  override fun didFailLoading(requestId: String, cancelled: Boolean) {
    events.add("failed $requestId cancelled=$cancelled")
  }

  override val storesResponseBodies = true
}

class ExpoNetworkReporterTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  private val sink = RecordingSink()

  /** A client that answers every request with [body] instead of reaching the network. */
  private fun client(body: String, contentType: String = "application/json", interceptor: Interceptor? = null): OkHttpClient {
    return OkHttpClient.Builder()
      .addInterceptor(ExpoNetworkReporter(sink))
      .apply { interceptor?.let(::addInterceptor) }
      .addInterceptor { chain ->
        Response.Builder()
          .request(chain.request())
          .protocol(Protocol.HTTP_1_1)
          .code(200)
          .message("OK")
          .body(body.toResponseBody(contentType.toMediaType()))
          .build()
      }
      .build()
  }

  @Test
  fun `reports a tagged request under its DevTools request id`() {
    val request = Request.Builder()
      .url("https://example.com/data")
      .post("hello".toRequestBody("text/plain".toMediaType()))
      .tag(DevToolsRequestId::class.java, DevToolsRequestId("js-1"))
      .build()

    val response = client("""{"ok":true}""").newCall(request).execute()
    Truth.assertThat(response.body?.string()).isEqualTo("""{"ok":true}""")

    Truth.assertThat(sink.events).containsExactly(
      "start js-1 POST https://example.com/data",
      "response js-1 200",
      "data js-1 11",
      "end js-1 11"
    ).inOrder()
    Truth.assertThat(sink.storedBody?.data).isEqualTo("""{"ok":true}""")
    Truth.assertThat(sink.storedBody?.base64Encoded).isFalse()
  }

  @Test
  fun `generates an id for an untagged request and keeps binary bodies as base64`() {
    val request = Request.Builder().url("https://example.com/image").build()

    client("png", contentType = "image/png").newCall(request).execute().body?.bytes()

    val requestId = sink.events.first().split(" ")[1]
    Truth.assertThat(requestId).isNotEmpty()
    Truth.assertThat(sink.events.last()).isEqualTo("end $requestId 3")
    Truth.assertThat(sink.storedBody?.base64Encoded).isTrue()
    Truth.assertThat(sink.storedBody?.data).isEqualTo("cG5n")
  }

  @Test
  fun `marks the request so the network inspector skips it`() {
    var seen: Request? = null
    val client = client(
      "{}",
      interceptor = Interceptor { chain ->
        seen = chain.request()
        chain.proceed(chain.request())
      }
    )

    client.newCall(Request.Builder().url("https://example.com/data").build()).execute().close()

    Truth.assertThat(ExpoNetworkReporter.isReported(requireNotNull(seen))).isTrue()
    Truth.assertThat(ExpoNetworkReporter.isReported(Request.Builder().url("https://example.com/data").build())).isFalse()
  }

  @Test
  fun `reports a request that fails before its response`() {
    val client = OkHttpClient.Builder()
      .addInterceptor(ExpoNetworkReporter(sink))
      .addInterceptor { throw IOException("offline") }
      .build()
    val request = Request.Builder()
      .url("https://example.com/data")
      .tag(DevToolsRequestId::class.java, DevToolsRequestId("js-2"))
      .build()

    assertThrows(IOException::class.java) {
      client.newCall(request).execute()
    }

    Truth.assertThat(sink.events).containsExactly(
      "start js-2 GET https://example.com/data",
      "failed js-2 cancelled=false"
    ).inOrder()
  }

  @Test
  fun `reports a call cancelled while its body is read as cancelled`() {
    MockWebServer().use { server ->
      server.enqueue(MockResponse().setBody("a".repeat(65_536)).throttleBody(1_024, 1, TimeUnit.SECONDS))
      val request = Request.Builder()
        .url(server.url("/data"))
        .tag(DevToolsRequestId::class.java, DevToolsRequestId("js-3"))
        .build()
      val call = OkHttpClient.Builder().addInterceptor(ExpoNetworkReporter(sink)).build().newCall(request)
      val response = call.execute()
      val source = requireNotNull(response.body).source()

      source.require(1)
      call.cancel()
      assertThrows(IOException::class.java) {
        source.readByteString()
      }
      response.close()

      Truth.assertThat(sink.events.last()).isEqualTo("failed js-3 cancelled=true")
    }
  }

  @Test
  fun `reports a call cancelled once its response returns as cancelled`() {
    val client = client(
      "{}",
      interceptor = Interceptor { chain ->
        chain.proceed(chain.request()).also { chain.call().cancel() }
      }
    )
    val request = Request.Builder()
      .url("https://example.com/data")
      .tag(DevToolsRequestId::class.java, DevToolsRequestId("js-4"))
      .build()

    assertThrows(IOException::class.java) {
      client.newCall(request).execute()
    }

    Truth.assertThat(sink.events).containsExactly(
      "start js-4 GET https://example.com/data",
      "response js-4 200",
      "failed js-4 cancelled=true"
    ).inOrder()
  }

  @Test
  fun `gives an empty request body preview when the body cannot be read`() {
    val unknownLength = object : RequestBody() {
      override fun contentType() = "text/plain".toMediaType()
      override fun contentLength(): Long = throw IOException("length")
      override fun writeTo(sink: BufferedSink) = Unit
    }
    val unwritable = object : RequestBody() {
      override fun contentType() = "text/plain".toMediaType()
      override fun contentLength() = 5L
      override fun writeTo(sink: BufferedSink) = throw IOException("write")
    }

    Truth.assertThat(ExpoNetworkReporter.requestBodyPreview(unknownLength)).isEmpty()
    Truth.assertThat(ExpoNetworkReporter.requestBodyPreview(unwritable)).isEmpty()
  }

  @Test
  fun `reports each redirect a request follows`() {
    MockWebServer().use { server ->
      server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", "/next"))
      server.enqueue(MockResponse().setResponseCode(301).setHeader("Location", "/final"))
      server.enqueue(MockResponse().setBody("done"))
      val client = OkHttpClient.Builder()
        .addExpoNetworkReporter(ExpoNetworkReporter(sink))
        .build()
      val request = Request.Builder()
        .url(server.url("/start"))
        .tag(DevToolsRequestId::class.java, DevToolsRequestId("js-3"))
        .build()

      client.newCall(request).execute().use { it.body?.string() }

      Truth.assertThat(sink.events).containsExactly(
        "start js-3 GET ${server.url("/start")}",
        "redirect js-3 GET ${server.url("/next")} from 302 ${server.url("/start")}",
        "redirect js-3 GET ${server.url("/final")} from 301 ${server.url("/next")}",
        "response js-3 200",
        "data js-3 4",
        "end js-3 4"
      ).inOrder()
    }
  }

  @Test
  fun `reports the redirects a request followed before it fails`() {
    MockWebServer().use { server ->
      repeat(21) { server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", "/loop")) }
      val client = OkHttpClient.Builder()
        .addExpoNetworkReporter(ExpoNetworkReporter(sink))
        .build()
      val request = Request.Builder()
        .url(server.url("/loop"))
        .tag(DevToolsRequestId::class.java, DevToolsRequestId("js-6"))
        .build()

      assertThrows(IOException::class.java) { client.newCall(request).execute() }

      Truth.assertThat(sink.events.count { it.startsWith("redirect js-6 GET ${server.url("/loop")} from 302 ") }).isEqualTo(20)
      Truth.assertThat(sink.events.last()).isEqualTo("failed js-6 cancelled=false")
    }
  }

  @Test
  fun `does not report a redirect served from the HTTP cache`() {
    MockWebServer().use { server ->
      server.enqueue(MockResponse().setResponseCode(301).setHeader("Location", "/final").setHeader("Cache-Control", "max-age=60"))
      server.enqueue(MockResponse().setHeader("Cache-Control", "no-store").setBody("first"))
      server.enqueue(MockResponse().setHeader("Cache-Control", "no-store").setBody("again"))
      val client = OkHttpClient.Builder()
        .cache(Cache(temporaryFolder.newFolder(), 1_048_576))
        .addExpoNetworkReporter(ExpoNetworkReporter(sink))
        .build()
      fun fetch(requestId: String) {
        val request = Request.Builder()
          .url(server.url("/start"))
          .tag(DevToolsRequestId::class.java, DevToolsRequestId(requestId))
          .build()
        client.newCall(request).execute().use { it.body?.string() }
      }

      fetch("js-4")
      sink.events.clear()
      fetch("js-5")

      Truth.assertThat(server.requestCount).isEqualTo(3)
      Truth.assertThat(sink.events).containsExactly(
        "start js-5 GET ${server.url("/start")}",
        "response js-5 200",
        "data js-5 5",
        "end js-5 5"
      ).inOrder()
    }
  }
}
