import Foundation
import Testing

@testable import ExpoObserve

private let canceled = "NSURLErrorDomain:-999"
private let offline = "NSURLErrorDomain:-1009"

private func request(
  _ url: URL = URL(string: "https://api.example.com/v1/items")!,
  method: String = "GET",
  statusCode: Int? = 200,
  durationMs: Double = 100,
  errorType: String? = nil
) -> NetworkRequest {
  return NetworkRequest(
    id: UUID(),
    url: url,
    method: method,
    statusCode: statusCode,
    networkProtocol: nil,
    requestBytesSent: nil,
    responseBytesReceived: nil,
    fetchType: nil,
    timings: NetworkRequest.Timings(
      fetchStart: nil,
      domainLookupStart: nil,
      domainLookupEnd: nil,
      connectStart: nil,
      connectEnd: nil,
      secureConnectionStart: nil,
      secureConnectionEnd: nil,
      requestStart: nil,
      requestEnd: nil,
      responseStart: nil,
      responseEnd: nil,
      measuredResponseEnd: nil,
      totalDuration: durationMs / 1000
    ),
    errorDescription: errorType.map { "error \($0)" },
    errorType: errorType,
    redirects: []
  )
}

private func include(_ filters: NetworkRequestFilter...) -> NetworkRequestFilterRule {
  return NetworkRequestFilterRule(exclude: false, filters: filters)
}

private func exclude(_ filters: NetworkRequestFilter...) -> NetworkRequestFilterRule {
  return NetworkRequestFilterRule(exclude: true, filters: filters)
}

private func withRules(_ rules: NetworkRequestFilterRule...) -> NetworkTracesConfiguration {
  return NetworkTracesConfiguration(enabled: true, filter: rules)
}

@Suite("NetworkTracesConfiguration")
struct NetworkTracesConfigurationTests {
  private let url = URL(string: "https://api.example.com/v1/items")!

  @Test
  func `records nothing by default`() {
    // Opt-in: an app that never configures `networkTraces` records no spans, so upgrading can't
    // silently add to a customer's event bill.
    let config = NetworkTracesConfiguration()
    #expect(!config.allows(request(url, method: "GET")))
    #expect(!config.allows(request(URL(string: "https://other.dev/x")!, method: "DELETE")))
  }

  @Test
  func `allows every request once enabled without a filter`() {
    let config = NetworkTracesConfiguration(enabled: true)
    #expect(config.allows(request(url, method: "GET")))
    #expect(config.allows(request(URL(string: "https://other.dev/x")!, method: "DELETE")))
  }

  @Test
  func `blocks every request while disabled, even ones matching the filter`() {
    let config = NetworkTracesConfiguration(enabled: false, hosts: ["api.example.com"], methods: nil)
    #expect(!config.allows(request(url, method: "GET")))
  }

  @Test
  func `matches hosts for exact case-insensitive equality`() {
    let config = NetworkTracesConfiguration(enabled: true, hosts: ["API.Example.com"], methods: nil)
    #expect(config.allows(request(url, method: "GET")))
    #expect(!config.allows(request(URL(string: "https://sub.api.example.com/x")!, method: "GET")))
    #expect(!config.allows(request(URL(string: "https://other.dev/x")!, method: "GET")))
  }

  @Test
  func `an empty host list blocks every request`() {
    // `nil` means unconstrained; an empty array is an allowlist with no entries.
    let config = NetworkTracesConfiguration(enabled: true, hosts: [], methods: nil)
    #expect(!config.allows(request(url, method: "GET")))
  }

  @Test
  func `matches methods case-insensitively`() {
    let config = NetworkTracesConfiguration(enabled: true, hosts: nil, methods: ["get", "Post"])
    #expect(config.allows(request(url, method: "GET")))
    #expect(config.allows(request(url, method: "POST")))
    #expect(!config.allows(request(url, method: "DELETE")))
  }

  @Test
  func `a request whose URL has no host never matches a host list`() {
    // A host allowlist means "only these hosts"; a hostless URL can't prove membership.
    let config = NetworkTracesConfiguration(enabled: true, hosts: ["api.example.com"], methods: nil)
    #expect(!config.allows(request(URL(string: "file:///tmp/payload.json")!, method: "GET")))
  }

  @Test
  func `round-trips through its persisted encoding`() throws {
    let full = NetworkTracesConfiguration(
      enabled: false,
      hosts: ["api.example.com", "cdn.example.com"],
      methods: ["GET"]
    )
    let decodedFull = try JSONDecoder().decode(
      NetworkTracesConfiguration.self,
      from: JSONEncoder().encode(full)
    )
    #expect(decodedFull.enabled == false)
    #expect(decodedFull.hosts == ["api.example.com", "cdn.example.com"])
    #expect(decodedFull.methods == ["GET"])
    let minimal = NetworkTracesConfiguration()
    let decodedMinimal = try JSONDecoder().decode(
      NetworkTracesConfiguration.self,
      from: JSONEncoder().encode(minimal)
    )
    #expect(!decodedMinimal.enabled)
    #expect(decodedMinimal.hosts == nil)
    #expect(decodedMinimal.methods == nil)
  }

  @Test
  func `a corrupt blob decodes to nothing, so callers fall back to the default policy`() {
    // The decode returns nil rather than a partial value, and both call sites apply
    // `?? NetworkTracesConfiguration()`. Falling open matters more than the mechanism here: a
    // corrupt preferences entry must never silently disable recording.
    for blob in ["", "not json", "[1,2]", #"{"enabled":false,"hosts":"nope"}"#] {
      let decoded = try? JSONDecoder().decode(
        NetworkTracesConfiguration.self,
        from: Data(blob.utf8)
      )
      #expect(decoded == nil, "expected \(blob) to fail decoding")
    }
  }

  @Test
  func `a blob persisted before filter rules keeps filtering by host`() throws {
    // Without the legacy fields, this blob would decode with no rules and record every request.
    let blob = #"{"enabled":true,"hosts":["api.example.com"]}"#
    let config = try JSONDecoder().decode(NetworkTracesConfiguration.self, from: Data(blob.utf8))
    #expect(config.allows(request(url)))
    #expect(!config.allows(request(URL(string: "https://other.dev/x")!)))
  }

  @Test
  func `failed matches errors and failure statuses, and not canceled requests`() {
    let config = withRules(include(NetworkRequestFilter(failed: true)))
    #expect(config.allows(request(statusCode: 404)))
    #expect(config.allows(request(statusCode: 503)))
    #expect(config.allows(request(statusCode: nil, errorType: offline)))
    #expect(!config.allows(request(statusCode: 200)))
    #expect(!config.allows(request(statusCode: nil, errorType: canceled)))
  }

  @Test
  func `failed false matches only requests that did not fail`() {
    let config = withRules(include(NetworkRequestFilter(failed: false)))
    #expect(config.allows(request(statusCode: 200)))
    #expect(!config.allows(request(statusCode: 500)))
  }

  @Test
  func `status codes replace the default failure statuses, but transport errors still fail`() {
    let config = withRules(include(NetworkRequestFilter(failed: true, statusCodes: [429...429, 500...599])))
    #expect(config.allows(request(statusCode: 429)))
    #expect(config.allows(request(statusCode: 502)))
    #expect(!config.allows(request(statusCode: 404)))
    #expect(config.allows(request(statusCode: nil, errorType: offline)))
    #expect(!config.allows(request(statusCode: nil, errorType: canceled)))
  }

  @Test
  func `slowerThanMs matches requests that take longer`() {
    let config = withRules(include(NetworkRequestFilter(slowerThanMs: 2000)))
    #expect(config.allows(request(durationMs: 2500)))
    #expect(!config.allows(request(durationMs: 2000)))
    #expect(!config.allows(request(durationMs: 100)))
  }

  @Test
  func `fields in one filter combine with AND, and filters in one rule with OR`() {
    let and = withRules(include(NetworkRequestFilter(failed: true, slowerThanMs: 2000)))
    #expect(and.allows(request(statusCode: 500, durationMs: 2500)))
    #expect(!and.allows(request(statusCode: 500)))
    #expect(!and.allows(request(durationMs: 2500)))

    let or = withRules(include(NetworkRequestFilter(failed: true), NetworkRequestFilter(slowerThanMs: 2000)))
    #expect(or.allows(request(statusCode: 500)))
    #expect(or.allows(request(durationMs: 2500)))
    #expect(!or.allows(request()))
  }

  @Test
  func `an exclude rule wins in any position`() {
    let cdn = URL(string: "https://cdn.example.com/a.png")!
    let excludeFirst = withRules(
      exclude(NetworkRequestFilter(hosts: ["cdn.example.com"])),
      include(NetworkRequestFilter(failed: true))
    )
    let excludeLast = withRules(
      include(NetworkRequestFilter(failed: true)),
      exclude(NetworkRequestFilter(hosts: ["cdn.example.com"]))
    )
    for config in [excludeFirst, excludeLast] {
      #expect(!config.allows(request(cdn, statusCode: 500)))
      #expect(config.allows(request(url, statusCode: 500)))
    }
  }

  @Test
  func `with only exclude rules, every other request is recorded`() {
    let config = withRules(exclude(NetworkRequestFilter(methods: ["OPTIONS"])))
    #expect(config.allows(request(method: "GET")))
    #expect(!config.allows(request(method: "OPTIONS")))
  }

  @Test
  func `a request that matches no include rule is dropped`() {
    let config = withRules(include(NetworkRequestFilter(hosts: ["other.dev"])))
    #expect(!config.allows(request(url)))
  }

  @Test
  func `not matches requests that the inner filter does not match`() {
    let cdn = URL(string: "https://cdn.example.com/a.png")!
    // Drop the CDN, but keep its failures.
    let config = withRules(
      exclude(NetworkRequestFilter(hosts: ["cdn.example.com"], not: NetworkRequestFilter(failed: true)))
    )
    #expect(!config.allows(request(cdn)))
    #expect(config.allows(request(cdn, statusCode: 500)))
    #expect(config.allows(request(url)))
  }

  @Test
  func `exclude with not keeps only the listed hosts`() {
    let config = withRules(
      exclude(NetworkRequestFilter(not: NetworkRequestFilter(hosts: ["api.example.com"]))),
      include(NetworkRequestFilter(failed: true))
    )
    #expect(config.allows(request(url, statusCode: 500)))
    #expect(!config.allows(request(url)))
    #expect(!config.allows(request(URL(string: "https://other.dev/x")!, statusCode: 500)))
  }

  @Test
  func `a nested not cancels out`() {
    let config = withRules(
      include(NetworkRequestFilter(not: NetworkRequestFilter(not: NetworkRequestFilter(failed: true))))
    )
    #expect(config.allows(request(statusCode: 500)))
    #expect(!config.allows(request()))
  }

  @Test
  func `filter rules round-trip through the persisted encoding`() throws {
    let original = withRules(
      exclude(NetworkRequestFilter(hosts: ["cdn.example.com"], not: NetworkRequestFilter(failed: true))),
      include(
        NetworkRequestFilter(methods: ["POST"], failed: true, statusCodes: [429...429, 500...599]),
        NetworkRequestFilter(slowerThanMs: 2000)
      )
    )
    let decoded = try JSONDecoder().decode(
      NetworkTracesConfiguration.self,
      from: JSONEncoder().encode(original)
    )
    let rules = try #require(decoded.filter)
    #expect(rules.map(\.exclude) == [true, false])
    #expect(rules[0].filters[0].hosts == ["cdn.example.com"])
    #expect(rules[0].filters[0].not?.failed == true)
    #expect(rules[1].filters[0].methods == ["POST"])
    #expect(rules[1].filters[0].statusCodes == [429...429, 500...599])
    #expect(rules[1].filters[1].slowerThanMs == 2000)
  }
}
