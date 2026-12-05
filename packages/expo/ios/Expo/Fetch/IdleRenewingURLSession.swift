// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation

/**
 Holds the `URLSession` for `expo/fetch` and replaces it before a request when no request has run
 on it for `idleTimeout`. URLSession sends no HTTP/2 keepalive pings, so it keeps reusing a
 connection that a NAT or load balancer dropped without a FIN or RST. A request on that connection
 waits about 10 seconds for `-1005`, and URLSession retries only idempotent requests, so a POST
 fails. A new session never reuses the old one's connections.

 Not thread-safe: `ExpoFetchModule` uses it only on the fetch request queue.
 */
internal final class IdleRenewingURLSession: @unchecked Sendable {
  static let defaultIdleTimeout: TimeInterval = 20

  private let idleTimeout: TimeInterval
  private let makeSession: () -> URLSession
  private let now: () -> UInt64
  private var session: URLSession?
  private var requestsInFlight = 0
  private var idleSince: UInt64 = 0

  /**
   `now` returns nanoseconds. `CLOCK_MONOTONIC_RAW` keeps counting while the device sleeps,
   which is when idle connections are most likely to be dropped.
   */
  init(
    idleTimeout: TimeInterval = defaultIdleTimeout,
    now: @escaping () -> UInt64 = { clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW) },
    makeSession: @escaping () -> URLSession
  ) {
    self.idleTimeout = idleTimeout
    self.now = now
    self.makeSession = makeSession
  }

  /**
   The session to start a request on. Call `requestDidFinish()` when the request finishes.
   Requests still running on a replaced session finish on it.
   */
  func sessionForNextRequest() -> URLSession {
    defer { requestsInFlight += 1 }
    if let session, requestsInFlight > 0 || Double(now() - idleSince) / 1_000_000_000 < idleTimeout {
      return session
    }
    session?.finishTasksAndInvalidate()
    let newSession = makeSession()
    session = newSession
    return newSession
  }

  func requestDidFinish() {
    requestsInFlight = max(0, requestsInFlight - 1)
    if requestsInFlight == 0 {
      idleSince = now()
    }
  }

  func invalidateAndCancel() {
    session?.invalidateAndCancel()
    session = nil
    requestsInFlight = 0
  }
}
