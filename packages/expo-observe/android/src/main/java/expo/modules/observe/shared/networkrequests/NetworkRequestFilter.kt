// Copyright 2025-present 650 Industries. All rights reserved.

package expo.modules.observe.shared.networkrequests

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/**
 * Conditions on a network request. Mirrors the JS `NetworkRequestFilter` type and the iOS
 * `NetworkRequestFilter`.
 *
 * Different fields combine with AND; entries within a field combine with OR. A field that is left
 * unset (`null`) places no constraint on its dimension, while a field set to an empty list allows
 * nothing through it (an empty allow-list matches no value), so any empty field drops every
 * request. A filter with no fields set matches every request, matching the no-filter default.
 *
 * A `NetworkRequestObserver` checks only `hosts` and `methods` (`matches(url, method)`), because it
 * decides when the request starts. The other fields need the completed request.
 */
internal data class NetworkRequestFilter(
  /**
   * Exact host matches, compared case-insensitively against the request URL's host.
   */
  val hosts: List<String>? = null,
  /**
   * Allowed HTTP methods (`GET`, `POST`, …), compared case-insensitively.
   */
  val methods: List<String>? = null,
  /**
   * Matches a failed request when `true`, and a request that did not fail when `false`.
   */
  val failed: Boolean? = null,
  /**
   * The status codes that count as a failure for `failed`. `null` uses the span error rule.
   */
  val statusCodes: List<IntRange>? = null,
  /**
   * Matches a request whose total duration is greater than this value, in milliseconds.
   */
  val slowerThanMs: Double? = null,
  /**
   * Matches a request that does not match this filter.
   */
  val not: NetworkRequestFilter? = null
) {
  /**
   * Returns whether a request with the given URL and method passes this filter. Host and method
   * comparisons are case-insensitive. An unset (`null`) field places no constraint on its
   * dimension; a field set to an empty list allows nothing through it.
   */
  fun matches(url: String, method: String): Boolean {
    hosts?.let { allowedHosts ->
      val host = hostOf(url)
      val allowed = allowedHosts.any { it.equals(host, ignoreCase = true) }
      if (!allowed) {
        return false
      }
    }
    methods?.let { allowedMethods ->
      val allowed = allowedMethods.any { it.equals(method, ignoreCase = true) }
      if (!allowed) {
        return false
      }
    }
    return true
  }

  /**
   * Returns whether a completed request passes every field of this filter.
   */
  fun matches(request: NetworkRequest): Boolean {
    if (!matches(request.url, request.method)) {
      return false
    }
    if (failed != null && request.isFailed(statusCodes) != failed) {
      return false
    }
    if (slowerThanMs != null && request.timings.totalDuration * 1_000 <= slowerThanMs) {
      return false
    }
    if (not != null && not.matches(request)) {
      return false
    }
    return true
  }

  private fun hostOf(url: String): String? {
    // Parse with OkHttp's `HttpUrl`, the same engine that issued the request, so host extraction
    // matches how the request was actually routed. `java.net.URI` is stricter (RFC 2396) and
    // rejects hosts OkHttp accepts (underscores, some IDN/Unicode forms), which would silently
    // drop a request a `hosts` entry was meant to match. A URL with no parseable host yields
    // `null` and can't match any `hosts` entry.
    return url.toHttpUrlOrNull()?.host
  }
}

/**
 * One item of the `filter` list. Mirrors the JS `NetworkRequestFilterRule` type, which JS
 * normalizes to this shape.
 */
internal data class NetworkRequestFilterRule(
  /** Whether a matching request is excluded. Otherwise it is included. */
  val exclude: Boolean,
  /** The rule matches a request when one of these filters matches it. */
  val filters: List<NetworkRequestFilter>
) {
  fun matches(request: NetworkRequest): Boolean {
    return filters.any { it.matches(request) }
  }
}
