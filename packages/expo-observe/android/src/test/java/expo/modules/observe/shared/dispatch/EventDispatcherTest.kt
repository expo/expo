package expo.modules.observe.shared.dispatch

import expo.modules.observe.shared.AppMetrics
import expo.modules.observe.shared.AppMetricsHost
import expo.modules.observe.shared.ObserveConsent
import io.mockk.*
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.UUID
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class EventDispatcherTest {
  private lateinit var mockServer: MockWebServer
  private lateinit var eventDispatcher: EventDispatcher
  private lateinit var httpClient: OkHttpClient
  private val testProjectId = "test-project-123"
  private val testEasClientId = UUID.randomUUID()

  @Before
  fun setUp() {
    // Setup MockWebServer
    mockServer = MockWebServer()
    mockServer.start()

    // Create a real OkHttpClient for testing
    httpClient = OkHttpClient()

    mockkObject(ObserveConsent)
    every { ObserveConsent.isGranted } returns true

    mockkObject(AppMetrics)
    every { AppMetrics.host } returns AppMetricsHost(clientId = { testEasClientId.toString() })

    // Create EventDispatcher with test dependencies
    eventDispatcher = EventDispatcher(
      projectId = testProjectId,
      httpClient = httpClient,
      baseUrl = mockServer.url("/").toString()
    )
  }

  @After
  fun tearDown() {
    mockServer.shutdown()
    unmockkAll()
  }

  @Test
  fun `a revoke during the request preparation starts no request`() =
    runTest {
      var granted = true
      mockkObject(ObserveConsent)
      every { ObserveConsent.isGranted } answers { granted }
      // The client id is read while the payload is built.
      every { AppMetrics.host } returns AppMetricsHost(clientId = {
        granted = false
        testEasClientId.toString()
      })
      mockServer.enqueue(MockResponse().setResponseCode(200))

      val result = eventDispatcher.dispatch(listOf(createTestEvent()))

      assertEquals(DispatchResult.RetryableFailure(retryAfterMs = null), result)
      assertEquals(0, mockServer.requestCount)
    }

  // Send the fully prepared request to MockWebServer without contacting the configured host.
  private fun localDispatcher(baseUrl: String, key: String?): EventDispatcher {
    val client = httpClient.newBuilder().addInterceptor { chain ->
      val request = chain.request()
      chain.proceed(request.newBuilder().url(mockServer.url(request.url.encodedPath)).build())
    }.build()
    return EventDispatcher(testProjectId, baseUrl, client, ingestionKey = key)
  }

  @Test
  fun `only Expo requests carry the ingestion key`() =
    runTest {
      val cases = listOf(
        Triple(OBSERVE_DEFAULT_BASE_URL, "test-key", "test-key"),
        Triple("https://o.expo.dev", "test-key", "test-key"),
        Triple(OBSERVE_DEFAULT_BASE_URL, null, null),
        Triple(OBSERVE_DEFAULT_BASE_URL, "x".repeat(1025), null),
        Triple(OBSERVE_DEFAULT_BASE_URL, "invalid\nkey", null),
        Triple("https://o.expo.dev.example/", "test-key", null),
        Triple("http://o.expo.dev/", "test-key", null)
      )
      for ((url, key, expected) in cases) {
        val dispatcher = localDispatcher(url, key)
        mockServer.enqueue(MockResponse().setResponseCode(200))
        assertEquals(DispatchResult.Success, dispatcher.dispatch(listOf(createTestEvent())))
        val request = requireNotNull(mockServer.takeRequest(5, TimeUnit.SECONDS))
        assertEquals(expected, request.getHeader("Expo-Observe-Ingestion-Key"))
      }
    }

  @Test
  fun `keyed uploads do not follow redirects`() =
    runTest {
      val dispatcher = localDispatcher(OBSERVE_DEFAULT_BASE_URL, "test-key")
      mockServer.enqueue(MockResponse().setResponseCode(302).setHeader("Location", mockServer.url("/redirect")))
      mockServer.enqueue(MockResponse().setResponseCode(200))

      val result = dispatcher.dispatch(listOf(createTestEvent()))

      assertTrue(result is DispatchResult.NonRetryableFailure)
      assertEquals(1, mockServer.requestCount)
    }

  @Test
  fun `dispatch returns Success on 200 response`() =
    runTest {
      // Arrange
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(200)
          .setBody("""{"eventsProcessed":1,"metricsInserted":13}""")
      )

      val events = listOf(createTestEvent())

      // Act
      val result = eventDispatcher.dispatch(events)

      // Assert
      assertEquals(DispatchResult.Success, result)
      assertEquals(1, mockServer.requestCount)

      val request = mockServer.takeRequest()
      assertEquals("POST", request.method)
      assertTrue(request.path?.contains(testProjectId) == true)
      assertEquals("application/json; charset=utf-8", request.getHeader("Content-Type"))
      assertNotNull(request.body)
    }

  @Test
  fun `dispatch returns Success on 201 response`() =
    runTest {
      // Arrange
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(201)
          .setBody("""{"status": "created"}""")
      )

      val events = listOf(createTestEvent())

      // Act
      val result = eventDispatcher.dispatch(events)

      // Assert
      assertEquals(DispatchResult.Success, result)
    }

  @Test
  fun `dispatch returns Success on empty event list without hitting the network`() =
    runTest {
      // Empty input is a no-op; we still report Success so the caller treats it as "nothing
      // to do" rather than as a transient failure to retry.
      val emptyEvents = emptyList<Event>()

      // Act
      val result = eventDispatcher.dispatch(emptyEvents)

      // Assert
      assertEquals(DispatchResult.Success, result)
      assertEquals(0, mockServer.requestCount)
    }

  @Test
  fun `dispatch returns NonRetryable on 400 error response`() =
    runTest {
      // Arrange
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(400)
          .setBody("""{"error": "Bad Request"}""")
      )

      val events = listOf(createTestEvent())

      // Act
      val result = eventDispatcher.dispatch(events)

      // Assert
      assertTrue("expected NonRetryable, got $result", result is DispatchResult.NonRetryableFailure)
      assertTrue((result as DispatchResult.NonRetryableFailure).reason.contains("400"))
      assertEquals(1, mockServer.requestCount)
    }

  @Test
  fun `dispatch returns PayloadTooLarge on 413 response`() =
    runTest {
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(413)
          .setBody("""{"error": "Payload Too Large"}""")
      )

      val result = eventDispatcher.dispatch(listOf(createTestEvent()))

      assertEquals(DispatchResult.PayloadTooLarge, result)
      assertEquals(1, mockServer.requestCount)
    }

  @Test
  fun `dispatch returns NonRetryable on 500 server error`() =
    runTest {
      // 500 is NOT in OTLP's retryable list — only 429/502/503/504 are. 500 means an
      // internal server error we can't reason about, so we drop the batch.
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(500)
          .setBody("""{"error": "Internal Server Error"}""")
      )

      val events = listOf(createTestEvent())

      // Act
      val result = eventDispatcher.dispatch(events)

      // Assert
      assertTrue("expected NonRetryable, got $result", result is DispatchResult.NonRetryableFailure)
      assertEquals(1, mockServer.requestCount)
    }

  @Test
  fun `dispatch returns Retryable on 503 with Retry-After header`() =
    runTest {
      // Server says 5 s; that's below the client's 60 s base, so `parseRetryAfter` clamps
      // up to base — the client wouldn't dispatch faster than that anyway.
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(503)
          .setHeader("Retry-After", "5")
          .setBody("""{"error": "Service Unavailable"}""")
      )

      val events = listOf(createTestEvent())

      val result = eventDispatcher.dispatch(events)

      assertTrue("expected Retryable, got $result", result is DispatchResult.RetryableFailure)
      assertEquals(
        DispatchUtils.backoffBaseMs,
        (result as DispatchResult.RetryableFailure).retryAfterMs
      )
    }

  @Test
  fun `dispatch returns Retryable on 429 without Retry-After`() =
    runTest {
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(429)
          .setBody("""{"error": "Too Many Requests"}""")
      )

      val result = eventDispatcher.dispatch(listOf(createTestEvent()))

      assertTrue("expected Retryable, got $result", result is DispatchResult.RetryableFailure)
      assertEquals(null, (result as DispatchResult.RetryableFailure).retryAfterMs)
    }

  @Test
  fun `dispatch includes the easClientId as a resource attribute`() =
    runTest {
      // Arrange
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(200)
          .setBody("""{"eventsProcessed":1,"metricsInserted":13}""")
      )

      val events = listOf(createTestEvent())

      // Act
      eventDispatcher.dispatch(events)

      // Assert
      val request = mockServer.takeRequest()
      val requestBody = request.body.readUtf8()
      val json = JSONObject(requestBody)
      val resource = json.getJSONArray("resourceMetrics").getJSONObject(0).getJSONObject("resource")
      val attributes = resource.getJSONArray("attributes")

      val clientIdAttribute = (0 until attributes.length())
        .map { attributes.getJSONObject(it) }
        .first { it.getString("key") == "expo.eas_client.id" }
      assertEquals(
        testEasClientId.toString(),
        clientIdAttribute.getJSONObject("value").getString("stringValue")
      )
    }

  @Test
  fun `dispatch sends multiple events in single request`() =
    runTest {
      // Arrange
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(200)
          .setBody("""{"eventsProcessed":1,"metricsInserted":13}""")
      )

      val events = listOf(
        createTestEvent(metricName = "metric1"),
        createTestEvent(metricName = "metric2"),
        createTestEvent(metricName = "metric3")
      )

      // Act
      val result = eventDispatcher.dispatch(events)

      // Assert
      assertEquals(DispatchResult.Success, result)
      assertEquals(1, mockServer.requestCount)

      val request = mockServer.takeRequest()
      val requestBody = request.body.readUtf8()
      val json = JSONObject(requestBody)
      val resourceMetrics = json.getJSONArray("resourceMetrics")

      assertEquals(3, resourceMetrics.length())
    }

  @Test
  fun `dispatch constructs correct endpoint URL`() =
    runTest {
      // Arrange
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(200)
          .setBody("""{"eventsProcessed":1,"metricsInserted":13}""")
      )

      val events = listOf(createTestEvent())

      // Act
      eventDispatcher.dispatch(events)

      // Assert
      val request = mockServer.takeRequest()
      assertEquals("/$testProjectId/v1/metrics", request.path)
    }

  @Test
  fun `dispatch returns Retryable on network failure`() =
    runTest {
      // Transport-level errors (DNS, TLS, timeouts, connection reset) are transient by
      // definition — fold them into Retryable(null) so the next dispatch round picks the
      // batch up again instead of crashing the WorkManager job.
      mockServer.shutdown() // Shutdown server to simulate network failure

      val events = listOf(createTestEvent())

      val result = eventDispatcher.dispatch(events)

      assertTrue("expected Retryable, got $result", result is DispatchResult.RetryableFailure)
      assertEquals(null, (result as DispatchResult.RetryableFailure).retryAfterMs)
    }

  @Test
  fun `dispatch maps metadata to OTel resource attributes`() =
    runTest {
      // Arrange
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(200)
          .setBody("""{"eventsProcessed":1,"metricsInserted":13}""")
      )

      val metadata = Metadata(
        appName = "TestApp",
        appIdentifier = "com.test.app",
        appVersion = "1.0.0",
        appBuildNumber = "100",
        appEasBuildId = null,
        appUpdatesInfo = null,
        languageTag = "en-US",
        deviceOs = "Android",
        deviceOsVersion = "14",
        deviceModel = "Pixel 8",
        deviceName = "TestDevice",
        expoSdkVersion = "52.0.0",
        reactNativeVersion = "0.76.0",
        clientVersion = "1.0.0"
      )

      val metric = EASMetric(
        sessionId = "session-123",
        timestamp = "2025-11-26T10:00:00.000Z",
        category = "performance",
        name = "app_start",
        value = 1500.0
      )

      val events = listOf(Event(metadata = metadata, metrics = listOf(metric)))

      // Act
      eventDispatcher.dispatch(events)

      // Assert
      val request = mockServer.takeRequest()
      val requestBody = request.body.readUtf8()
      val json = JSONObject(requestBody)
      val resource = json.getJSONArray("resourceMetrics").getJSONObject(0).getJSONObject("resource")
      val attributes = resource.getJSONArray("attributes")

      val stringAttributes = (0 until attributes.length())
        .map { attributes.getJSONObject(it) }
        .associate { it.getString("key") to it.getJSONObject("value").getString("stringValue") }

      assertEquals("com.test.app", stringAttributes["service.name"])
      assertEquals("1.0.0", stringAttributes["service.version"])
      assertEquals("100", stringAttributes["expo.app.build_number"])
      assertEquals("en-US", stringAttributes["browser.language"])
      assertEquals("Android", stringAttributes["os.name"])
      assertEquals("14", stringAttributes["os.version"])
      assertEquals("Pixel 8", stringAttributes["device.model.identifier"])
      assertEquals("TestDevice", stringAttributes["device.model.name"])
      assertEquals("52.0.0", stringAttributes["expo.sdk.version"])
      assertEquals("0.76.0", stringAttributes["expo.react_native.version"])
      assertEquals("1.0.0", stringAttributes["telemetry.sdk.version"])
      assertEquals("TestApp", stringAttributes["expo.app.name"])
    }

  @Test
  fun `dispatch handles 299 response as Success`() =
    runTest {
      // Arrange
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(299)
          .setBody("""{"eventsProcessed":1,"metricsInserted":13}""")
      )

      val events = listOf(createTestEvent())

      // Act
      val result = eventDispatcher.dispatch(events)

      // Assert
      assertEquals(DispatchResult.Success, result)
    }

  @Test
  fun `dispatch returns PartialSuccess on 200 with partial_success that rejected records`() =
    runTest {
      // A 2xx body that includes `partialSuccess` with rejectedDataPoints > 0 means the
      // collector accepted the batch but rejected those rows server-side. Surface as
      // `PartialSuccess` so the caller logs the per-record rejection without describing it
      // as a wholesale drop.
      mockServer.enqueue(
        MockResponse()
          .setResponseCode(200)
          .setBody("""{"partialSuccess":{"rejectedDataPoints":3,"errorMessage":"metric_kind_mismatch"}}""")
      )

      val result = eventDispatcher.dispatch(listOf(createTestEvent()))

      assertEquals(
        DispatchResult.PartialSuccess(
          OTPartialSuccess(rejectedDataPoints = 3, errorMessage = "metric_kind_mismatch")
        ),
        result
      )
    }

  @Test
  fun `metrics, logs, and spans are sent as compact JSON`() =
    runTest {
      repeat(3) {
        mockServer.enqueue(MockResponse().setResponseCode(200).setBody("{}"))
      }
      val log = LogEvent(
        sessionId = "test-session",
        timestamp = "2025-11-26T10:00:00.000Z",
        name = "test_log",
        severity = "info"
      )
      val span = OTSpan(
        traceId = "0af7651916cd43dd8448eb211c80319c",
        spanId = "b7ad6b7169203331",
        name = "GET",
        kind = 3,
        startTimeUnixNano = 1_000_000,
        endTimeUnixNano = 2_000_000,
        attributes = emptyList(),
        events = emptyList()
      )
      val results = listOf(
        eventDispatcher.dispatch(listOf(createTestEvent())),
        eventDispatcher.dispatchLogs(listOf(createTestEvent().copy(logs = listOf(log)))),
        eventDispatcher.dispatchSpans(listOf(SpanBatch(event = createTestEvent(), spans = listOf(span))))
      )
      assertEquals(List(3) { DispatchResult.Success }, results)
      repeat(3) {
        val request = requireNotNull(mockServer.takeRequest(5, TimeUnit.SECONDS)) { "Expected a request" }
        val body = request.body.readUtf8()
        assertFalse("Request body is pretty-printed: $body", body.contains('\n'))
      }
    }

  // Helper function to create test events
  private fun createTestEvent(metricName: String = "test_metric"): Event {
    val metadata = Metadata(
      appName = "TestApp",
      appIdentifier = "com.test.app",
      appVersion = "1.0.0",
      appBuildNumber = "1",
      appEasBuildId = null,
      appUpdatesInfo = null,
      languageTag = "en",
      deviceOs = "Android",
      deviceOsVersion = "14",
      deviceModel = "TestDevice",
      deviceName = "TestDevice",
      expoSdkVersion = "52.0.0",
      reactNativeVersion = "0.76.0",
      clientVersion = "1.0.0"
    )

    val metric = EASMetric(
      sessionId = "test-session",
      timestamp = "2025-11-26T10:00:00.000Z",
      category = "test",
      name = metricName,
      value = 123.45
    )

    return Event(metadata = metadata, metrics = listOf(metric))
  }
}
