package expo.modules.observe.shared.dispatch

import android.util.Log
import expo.modules.observe.shared.AppMetrics
import expo.modules.observe.shared.ObserveConsent
import expo.modules.observe.BuildConfig
import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import kotlin.coroutines.resume

// TODO: Make this safe for concurrent usage
internal class EventDispatcher(
  val projectId: String,
  val baseUrl: String,
  httpClient: OkHttpClient = OkHttpClient(),
  ingestionKey: String? = null
) {
  // WorkManager serializes this key along with the rest of its 10 KiB input.
  val ingestionKey = ingestionKey?.takeIf { key ->
    (baseUrl == OBSERVE_DEFAULT_BASE_URL || baseUrl == OBSERVE_DEFAULT_BASE_URL.removeSuffix("/")) &&
      key.length in 1..1024 && key.all { it in '!'..'~' }
  }

  // OkHttp can forward custom headers to a redirect target.
  private val httpClient = if (this.ingestionKey == null) {
    httpClient
  } else {
    httpClient.newBuilder().followRedirects(false).build()
  }

  private val baseProjectUrl: String
    get() = when (baseUrl.endsWith("/")) {
      true -> "${baseUrl}$projectId"
      else -> "$baseUrl/$projectId"
    }

  private fun metricsEndpointUrl(): String = "$baseProjectUrl/v1/metrics"

  private fun logsEndpointUrl(): String = "$baseProjectUrl/v1/logs"

  private fun tracesEndpointUrl(): String = "$baseProjectUrl/v1/traces"

  /**
   * POSTs `events` to the metrics endpoint and classifies the response per the OTLP retry
   * spec. Non-throwing: payload-encoding errors collapse to `NonRetryable` (same bytes will
   * fail again), transport errors collapse to `Retryable(null)` (transient by definition).
   */
  suspend fun dispatch(events: List<Event>): DispatchResult =
    suspendCancellableCoroutine { continuation ->
      if (events.isEmpty()) {
        // Empty input isn't a server response - signal success.
        continuation.resume(DispatchResult.Success)
        return@suspendCancellableCoroutine Unit
      }
      val clientId = AppMetrics.host.clientId()
      val body = try {
        OTRequestBody(
          resourceMetrics = events.map { it.toOTEvent(clientId) }
        ).toJson()
      } catch (e: Exception) {
        Log.w(OBSERVE_TAG, "Encoding metrics request body failed: ${e.message}")
        continuation.resume(DispatchResult.NonRetryableFailure("encoding error: ${e.message}"))
        return@suspendCancellableCoroutine Unit
      }
      executePost(continuation, metricsEndpointUrl(), body)
    }

  /**
   * Dispatches log records to `{baseUrl}/{projectId}/v1/logs`. Always uses the
   * OTLP wire shape — there is no legacy logs endpoint.
   */
  suspend fun dispatchLogs(events: List<Event>): DispatchResult =
    suspendCancellableCoroutine { continuation ->
      val clientId = AppMetrics.host.clientId()
      val resourceLogs = events
        .filter { it.logs.isNotEmpty() }
        .map { it.toOTResourceLogs(clientId) }
      if (resourceLogs.isEmpty()) {
        continuation.resume(DispatchResult.Success)
        return@suspendCancellableCoroutine Unit
      }
      val body = try {
        OTLogsRequestBody(resourceLogs = resourceLogs).toJson()
      } catch (e: Exception) {
        Log.w(OBSERVE_TAG, "Encoding logs request body failed: ${e.message}")
        continuation.resume(DispatchResult.NonRetryableFailure("encoding error: ${e.message}"))
        return@suspendCancellableCoroutine Unit
      }
      executePost(continuation, logsEndpointUrl(), body)
    }

  /**
   * Dispatches span batches to `{baseUrl}/{projectId}/v1/traces`. Each batch carries one
   * session's spans plus the event holding that session's resource metadata.
   */
  suspend fun dispatchSpans(batches: List<SpanBatch>): DispatchResult =
    suspendCancellableCoroutine { continuation ->
      if (batches.isEmpty()) {
        // Empty input isn't a server response - signal success.
        continuation.resume(DispatchResult.Success)
        return@suspendCancellableCoroutine Unit
      }
      val clientId = AppMetrics.host.clientId()
      val body = try {
        OTTracesRequestBody(
          resourceSpans = batches.map { it.event.toOTResourceSpans(clientId, it.spans) }
        ).toJson()
      } catch (e: Exception) {
        Log.w(OBSERVE_TAG, "Encoding traces request body failed: ${e.message}")
        continuation.resume(DispatchResult.NonRetryableFailure("encoding error: ${e.message}"))
        return@suspendCancellableCoroutine Unit
      }
      executePost(continuation, tracesEndpointUrl(), body)
    }

  private fun executePost(
    continuation: kotlinx.coroutines.CancellableContinuation<DispatchResult>,
    endpointUrl: String,
    body: String
  ) {
    Log.d(OBSERVE_TAG, "Sending events to $endpointUrl")

    val request = Request
      .Builder()
      .url(endpointUrl)
      // Tells the network observer to skip this request so our own telemetry uploads don't get
      // logged back into the network-request stream. The interceptor strips the header before
      // forwarding so the server never sees it. Keep the name in sync with `INTERNAL_HEADER_NAME`
      // in `appmetrics/networkrequests/NetworkRequestInterceptor.kt`.
      .addHeader("Expo-AppMetrics-Skip", "1")
      .apply {
        ingestionKey?.let { header("Expo-Observe-Ingestion-Key", it) }
      }
      .post(body.toRequestBody("application/json".toMediaType()))
      .build()

    if (BuildConfig.DEBUG) {
      Log.d(OBSERVE_TAG, body)
    }

    val call = httpClient.newCall(request)

    continuation.invokeOnCancellation {
      call.cancel()
    }

    // Checked right before the request starts, so a revoke during the preparation stops it. The
    // retryable result ends the dispatch loop without moving the cursors.
    if (!ObserveConsent.isGranted) {
      continuation.resume(DispatchResult.RetryableFailure(retryAfterMs = null))
      return
    }
    val response = try {
      call.execute()
    } catch (e: Exception) {
      Log.w(OBSERVE_TAG, "Transport error talking to $endpointUrl: ${e.message}")
      continuation.resume(DispatchResult.RetryableFailure(retryAfterMs = null))
      return
    }

    val responseBody = response.body?.string()
    val retryAfterHeader = response.header("Retry-After")
    val result = DispatchUtils.classifyResponse(
      statusCode = response.code,
      retryAfterHeader = retryAfterHeader,
      responseBody = responseBody,
      bodyExcerpt = { DispatchUtils.bodyExcerpt(responseBody) }
    )

    when (result) {
      is DispatchResult.Success ->
        Log.d(OBSERVE_TAG, "Server responded successfully with ${response.code} and data: $responseBody")
      is DispatchResult.PartialSuccess ->
        Log.w(
          OBSERVE_TAG,
          "Server responded with ${response.code} (partial success, rejected " +
            "${result.partial.rejectedCount}: ${result.partial.errorMessage ?: "no error message"}) "
        )
      is DispatchResult.RetryableFailure ->
        Log.w(OBSERVE_TAG, "Server responded with ${response.code} (retryable) and data: $responseBody")
      is DispatchResult.PayloadTooLarge ->
        Log.w(OBSERVE_TAG, "Server responded with ${response.code} (payload too large) and data: $responseBody")
      is DispatchResult.NonRetryableFailure ->
        Log.w(
          OBSERVE_TAG,
          "Server responded with ${response.code} (non-retryable, ${result.reason}) and data: $responseBody"
        )
    }

    continuation.resume(result)
  }
}
