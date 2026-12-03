// Copyright 2025-present 650 Industries. All rights reserved.

import Foundation

/// Conditions on a network request. Mirrors the JS `NetworkRequestFilter` type.
///
/// Different fields combine with AND; entries within a field combine with OR. A field that is left
/// unset places no constraint on its dimension, while a field set to an empty array allows nothing
/// through it (an empty allow-list matches no value), so any empty field drops every request. A
/// filter with no fields set matches every request, matching the no-filter default.
///
/// A `NetworkRequestObserver` checks only `hosts` and `methods` (`matches(url:method:)`), because it
/// decides when the request starts. The other fields need the completed request.
///
/// A class, because `not` holds the same type and a struct can't store itself.
final class NetworkRequestFilter: Codable, Sendable {
  let hosts: [String]?

  let methods: [String]?

  /// Matches a failed request when `true`, and a request that did not fail when `false`.
  let failed: Bool?

  /// The status codes that count as a failure for `failed`. `nil` uses the span error rule.
  let statusCodes: [ClosedRange<Int>]?

  /// Matches a request whose total duration is greater than this value, in milliseconds.
  let slowerThanMs: Double?

  /// Matches a request that does not match this filter.
  let not: NetworkRequestFilter?

  init(
    hosts: [String]? = nil,
    methods: [String]? = nil,
    failed: Bool? = nil,
    statusCodes: [ClosedRange<Int>]? = nil,
    slowerThanMs: Double? = nil,
    not: NetworkRequestFilter? = nil
  ) {
    self.hosts = hosts
    self.methods = methods
    self.failed = failed
    self.statusCodes = statusCodes
    self.slowerThanMs = slowerThanMs
    self.not = not
  }

  /// Returns whether a request with the given URL and method passes this filter. Host and method
  /// comparisons are case-insensitive. An unset (`nil`) field places no constraint on its
  /// dimension; a field set to an empty array allows nothing through it.
  func matches(url: URL, method: String) -> Bool {
    if let hosts {
      let host = url.host?.lowercased()
      let allowed = hosts.contains { $0.lowercased() == host }
      if !allowed {
        return false
      }
    }
    if let methods {
      let requestMethod = method.uppercased()
      let allowed = methods.contains { $0.uppercased() == requestMethod }
      if !allowed {
        return false
      }
    }
    return true
  }

  /// Returns whether a completed request passes every field of this filter.
  func matches(_ request: NetworkRequest) -> Bool {
    if !matches(url: request.url, method: request.method) {
      return false
    }
    if let failed, request.isFailed(statusCodes: statusCodes) != failed {
      return false
    }
    if let slowerThanMs, request.timings.totalDuration * 1000 <= slowerThanMs {
      return false
    }
    if let not, not.matches(request) {
      return false
    }
    return true
  }
}

/// One item of the `filter` list. Mirrors the JS `NetworkRequestFilterRule` type, which JS
/// normalizes to this shape.
struct NetworkRequestFilterRule: Codable, Sendable {
  /// Whether a matching request is excluded. Otherwise it is included.
  var exclude: Bool

  /// The rule matches a request when one of these filters matches it.
  var filters: [NetworkRequestFilter]

  func matches(_ request: NetworkRequest) -> Bool {
    return filters.contains { $0.matches(request) }
  }
}
