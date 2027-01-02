package expo.modules.observe.shared.networkrequests

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.UUID

private const val API = "https://api.example.com/v1/items"
private const val CDN = "https://cdn.example.com/a.png"
private const val OFFLINE = "java.net.UnknownHostException"

private fun request(
  url: String = API,
  method: String = "GET",
  statusCode: Int? = 200,
  durationMs: Double = 100.0,
  errorType: String? = null,
  canceled: Boolean = false
) = NetworkRequest(
  id = UUID.randomUUID(),
  url = url,
  method = method,
  statusCode = statusCode,
  networkProtocol = null,
  requestBytesSent = null,
  responseBytesReceived = null,
  timings = NetworkRequest.Timings(
    fetchStart = null,
    domainLookupStart = null,
    domainLookupEnd = null,
    connectStart = null,
    connectEnd = null,
    secureConnectionStart = null,
    secureConnectionEnd = null,
    requestStart = null,
    requestEnd = null,
    responseStart = null,
    responseEnd = null,
    measuredResponseEnd = null,
    totalDuration = durationMs / 1_000
  ),
  errorDescription = errorType?.let { "error $it" },
  errorType = errorType,
  canceled = canceled,
  redirects = emptyList()
)

private fun include(vararg filters: NetworkRequestFilter) = NetworkRequestFilterRule(exclude = false, filters = filters.toList())

private fun exclude(vararg filters: NetworkRequestFilter) = NetworkRequestFilterRule(exclude = true, filters = filters.toList())

private fun withRules(vararg rules: NetworkRequestFilterRule) = NetworkTracesConfiguration(enabled = true, filter = rules.toList())

@RunWith(RobolectricTestRunner::class)
@Config(manifest = Config.NONE, sdk = [28])
class NetworkTracesConfigurationTest {
  @Test
  fun `records nothing by default`() {
    // Opt-in: an app that never configures `networkTraces` records no spans, so upgrading can't
    // silently add to a customer's event bill.
    val config = NetworkTracesConfiguration()
    assertFalse(config.allows(request("https://api.example.com/items", "GET")))
    assertFalse(config.allows(request("https://other.dev/x", "DELETE")))
  }

  @Test
  fun `allows every request once enabled without a filter`() {
    val config = NetworkTracesConfiguration(enabled = true)
    assertTrue(config.allows(request("https://api.example.com/items", "GET")))
    assertTrue(config.allows(request("https://other.dev/x", "DELETE")))
  }

  @Test
  fun `blocks every request while disabled, even ones matching the filter`() {
    val config = NetworkTracesConfiguration(enabled = false, hosts = listOf("api.example.com"))
    assertFalse(config.allows(request("https://api.example.com/items", "GET")))
  }

  @Test
  fun `matches hosts for exact case-insensitive equality`() {
    val config = NetworkTracesConfiguration(enabled = true, hosts = listOf("API.Example.com"))
    assertTrue(config.allows(request("https://api.example.com/items", "GET")))
    assertFalse(config.allows(request("https://sub.api.example.com/items", "GET")))
    assertFalse(config.allows(request("https://other.dev/x", "GET")))
  }

  @Test
  fun `an empty host list blocks every request`() {
    // `null` means unconstrained; an empty list is an allowlist with no entries.
    val config = NetworkTracesConfiguration(enabled = true, hosts = emptyList())
    assertFalse(config.allows(request("https://api.example.com/items", "GET")))
  }

  @Test
  fun `matches methods case-insensitively`() {
    val config = NetworkTracesConfiguration(enabled = true, methods = listOf("get", "Post"))
    assertTrue(config.allows(request("https://api.example.com/items", "GET")))
    assertTrue(config.allows(request("https://api.example.com/items", "POST")))
    assertFalse(config.allows(request("https://api.example.com/items", "DELETE")))
  }

  @Test
  fun `a request whose URL has no parseable host never matches a host list`() {
    // A host allowlist means "only these hosts"; an unparseable URL can't prove membership.
    val config = NetworkTracesConfiguration(enabled = true, hosts = listOf("api.example.com"))
    assertFalse(config.allows(request("not a url", "GET")))
  }

  @Test
  fun `round-trips through the preferences encoding`() {
    val full = NetworkTracesConfiguration(
      enabled = false,
      hosts = listOf("api.example.com", "cdn.example.com"),
      methods = listOf("GET")
    )
    assertEquals(full, NetworkTracesConfiguration.fromJson(full.toJson()))
    val minimal = NetworkTracesConfiguration()
    val restored = NetworkTracesConfiguration.fromJson(minimal.toJson())
    assertEquals(minimal, restored)
    assertNull(restored.hosts)
    assertNull(restored.methods)
  }

  @Test
  fun `falls back to the default policy for a malformed blob`() {
    // A corrupt preferences entry must never disable recording or crash module creation. The
    // first three reach the `runCatching` fallback (`JSONObject(json)` itself throws); the last
    // parses cleanly and leaves `hosts` null, since `optJSONArray` returns null for a non-array.
    for (blob in listOf("", "not json", "[1,2]", """{"hosts":"nope"}""")) {
      assertEquals(NetworkTracesConfiguration(), NetworkTracesConfiguration.fromJson(blob))
    }
    // Recovers the readable fields instead of discarding the whole blob, unlike iOS, where a
    // `hosts` of the wrong type fails the decode and resets `enabled` too. Both fall open on the
    // blobs this code actually writes; they differ only for a partially corrupt one.
    assertEquals(
      NetworkTracesConfiguration(enabled = false),
      NetworkTracesConfiguration.fromJson("""{"enabled":false,"hosts":"nope"}""")
    )
  }

  @Test
  fun `a blob persisted before filter rules keeps filtering by host`() {
    // Without the legacy fields, this blob would decode with no rules and record every request.
    val config = NetworkTracesConfiguration.fromJson("""{"enabled":true,"hosts":["api.example.com"]}""")
    assertTrue(config.allows(request(API)))
    assertFalse(config.allows(request("https://other.dev/x")))
  }

  @Test
  fun `failed matches errors and failure statuses, and not canceled requests`() {
    val config = withRules(include(NetworkRequestFilter(failed = true)))
    assertTrue(config.allows(request(statusCode = 404)))
    assertTrue(config.allows(request(statusCode = 503)))
    assertTrue(config.allows(request(statusCode = null, errorType = OFFLINE)))
    assertFalse(config.allows(request(statusCode = 200)))
    assertFalse(config.allows(request(statusCode = null, errorType = "java.io.IOException", canceled = true)))
  }

  @Test
  fun `failed false matches only requests that did not fail`() {
    val config = withRules(include(NetworkRequestFilter(failed = false)))
    assertTrue(config.allows(request(statusCode = 200)))
    assertFalse(config.allows(request(statusCode = 500)))
  }

  @Test
  fun `status codes replace the default failure statuses, but transport errors still fail`() {
    val config = withRules(include(NetworkRequestFilter(failed = true, statusCodes = listOf(429..429, 500..599))))
    assertTrue(config.allows(request(statusCode = 429)))
    assertTrue(config.allows(request(statusCode = 502)))
    assertFalse(config.allows(request(statusCode = 404)))
    assertTrue(config.allows(request(statusCode = null, errorType = OFFLINE)))
    assertFalse(config.allows(request(statusCode = null, errorType = "java.io.IOException", canceled = true)))
  }

  @Test
  fun `a failure status wins over a cancel`() {
    val failed = withRules(include(NetworkRequestFilter(failed = true)))
    assertTrue(failed.allows(request(statusCode = 500, errorType = "java.io.IOException", canceled = true)))

    val notModified = withRules(include(NetworkRequestFilter(failed = true, statusCodes = listOf(304..304))))
    assertTrue(notModified.allows(request(statusCode = 304, canceled = true)))
  }

  @Test
  fun `slowerThanMs matches requests that take longer`() {
    val config = withRules(include(NetworkRequestFilter(slowerThanMs = 2000.0)))
    assertTrue(config.allows(request(durationMs = 2500.0)))
    assertFalse(config.allows(request(durationMs = 2000.0)))
    assertFalse(config.allows(request(durationMs = 100.0)))
  }

  @Test
  fun `fields in one filter combine with AND, and filters in one rule with OR`() {
    val and = withRules(include(NetworkRequestFilter(failed = true, slowerThanMs = 2000.0)))
    assertTrue(and.allows(request(statusCode = 500, durationMs = 2500.0)))
    assertFalse(and.allows(request(statusCode = 500)))
    assertFalse(and.allows(request(durationMs = 2500.0)))

    val or = withRules(include(NetworkRequestFilter(failed = true), NetworkRequestFilter(slowerThanMs = 2000.0)))
    assertTrue(or.allows(request(statusCode = 500)))
    assertTrue(or.allows(request(durationMs = 2500.0)))
    assertFalse(or.allows(request()))
  }

  @Test
  fun `an exclude rule wins in any position`() {
    val excludeFirst = withRules(
      exclude(NetworkRequestFilter(hosts = listOf("cdn.example.com"))),
      include(NetworkRequestFilter(failed = true))
    )
    val excludeLast = withRules(
      include(NetworkRequestFilter(failed = true)),
      exclude(NetworkRequestFilter(hosts = listOf("cdn.example.com")))
    )
    for (config in listOf(excludeFirst, excludeLast)) {
      assertFalse(config.allows(request(CDN, statusCode = 500)))
      assertTrue(config.allows(request(API, statusCode = 500)))
    }
  }

  @Test
  fun `with only exclude rules, every other request is recorded`() {
    val config = withRules(exclude(NetworkRequestFilter(methods = listOf("OPTIONS"))))
    assertTrue(config.allows(request(method = "GET")))
    assertFalse(config.allows(request(method = "OPTIONS")))
  }

  @Test
  fun `a request that matches no include rule is dropped`() {
    val config = withRules(include(NetworkRequestFilter(hosts = listOf("other.dev"))))
    assertFalse(config.allows(request(API)))
  }

  @Test
  fun `not matches requests that the inner filter does not match`() {
    // Drop the CDN, but keep its failures.
    val config = withRules(
      exclude(NetworkRequestFilter(hosts = listOf("cdn.example.com"), not = NetworkRequestFilter(failed = true)))
    )
    assertFalse(config.allows(request(CDN)))
    assertTrue(config.allows(request(CDN, statusCode = 500)))
    assertTrue(config.allows(request(API)))
  }

  @Test
  fun `exclude with not keeps only the listed hosts`() {
    val config = withRules(
      exclude(NetworkRequestFilter(not = NetworkRequestFilter(hosts = listOf("api.example.com")))),
      include(NetworkRequestFilter(failed = true))
    )
    assertTrue(config.allows(request(API, statusCode = 500)))
    assertFalse(config.allows(request(API)))
    assertFalse(config.allows(request("https://other.dev/x", statusCode = 500)))
  }

  @Test
  fun `a nested not cancels out`() {
    val config = withRules(
      include(NetworkRequestFilter(not = NetworkRequestFilter(not = NetworkRequestFilter(failed = true))))
    )
    assertTrue(config.allows(request(statusCode = 500)))
    assertFalse(config.allows(request()))
  }

  @Test
  fun `filter rules round-trip through the preferences encoding`() {
    val original = withRules(
      exclude(NetworkRequestFilter(hosts = listOf("cdn.example.com"), not = NetworkRequestFilter(failed = true))),
      include(
        NetworkRequestFilter(methods = listOf("POST"), failed = true, statusCodes = listOf(429..429, 500..599)),
        NetworkRequestFilter(slowerThanMs = 2000.0)
      )
    )
    assertEquals(original, NetworkTracesConfiguration.fromJson(original.toJson()))
  }
}
