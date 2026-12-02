// Copyright 2025-present 650 Industries. All rights reserved.

import Foundation

/// Which network requests get recorded as spans. Unlike the dispatch-side gates, a request
/// rejected here never reaches disk.
///
/// Persisted, so requests observed before JS configures anything follow the last-applied setting.
internal struct NetworkTracesConfiguration: Codable, Sendable {
  var enabled: Bool = false

  /// Allowed hosts from a configuration that SDK 58 persisted, before `filter` existed. New
  /// configurations leave it `nil` and use `filter`.
  var hosts: [String]?

  /// Allowed HTTP methods from a configuration that SDK 58 persisted. See `hosts`.
  var methods: [String]?

  /// The include and exclude rules. `nil` records every request that `hosts` and `methods` allow.
  var filter: [NetworkRequestFilterRule]?

  /// Whether a completed request should be recorded. A matching exclude rule wins, whatever its
  /// position. Without include rules, every other request is recorded. Otherwise, a request is
  /// recorded only when an include rule matches it.
  func allows(_ request: NetworkRequest) -> Bool {
    guard enabled else {
      return false
    }
    guard let filter else {
      return NetworkRequestFilter(hosts: hosts, methods: methods).matches(url: request.url, method: request.method)
    }
    if filter.contains(where: { $0.exclude && $0.matches(request) }) {
      return false
    }
    return filter.allSatisfy(\.exclude) || filter.contains { !$0.exclude && $0.matches(request) }
  }
}
