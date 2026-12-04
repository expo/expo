// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import Expo

@Suite("IdleRenewingURLSession")
struct IdleRenewingURLSessionTests {
  private final class InvalidationRecorder: NSObject, URLSessionDelegate, @unchecked Sendable {
    private let lock = NSLock()
    private var invalidated: [URLSession] = []

    func urlSession(_ session: URLSession, didBecomeInvalidWithError error: (any Error)?) {
      lock.withLock { invalidated.append(session) }
    }

    func isInvalidated(_ session: URLSession) -> Bool {
      lock.withLock { invalidated.contains { $0 === session } }
    }
  }

  private final class Harness {
    var nanoseconds: UInt64 = 1_000_000_000
    var sessions: [URLSession] = []
    let recorder = InvalidationRecorder()
    lazy var idleSession = IdleRenewingURLSession(idleTimeout: 20, now: { self.nanoseconds }) {
      let session = URLSession(configuration: .ephemeral, delegate: self.recorder, delegateQueue: nil)
      self.sessions.append(session)
      return session
    }

    func advance(seconds: Double) {
      nanoseconds += UInt64(seconds * 1_000_000_000)
    }

    /// Starts and finishes a request, returning the session it started on.
    func request(takingSeconds seconds: Double = 0) -> URLSession {
      let session = idleSession.sessionForNextRequest()
      advance(seconds: seconds)
      idleSession.requestDidFinish()
      return session
    }

    deinit {
      idleSession.invalidateAndCancel()
    }
  }

  @Test
  func `reuses the session while requests keep coming`() {
    let harness = Harness()
    let first = harness.request()
    harness.advance(seconds: 15)
    let second = harness.request()
    harness.advance(seconds: 15)
    let third = harness.request()

    #expect(first === second)
    #expect(second === third)
    #expect(harness.sessions.count == 1)
  }

  @Test
  func `replaces and invalidates the session after it was idle for the timeout`() async throws {
    let harness = Harness()
    let first = harness.request()
    harness.advance(seconds: 20)
    let second = harness.request()

    #expect(first !== second)
    #expect(harness.sessions.count == 2)
    for _ in 0..<100 where !harness.recorder.isInvalidated(first) {
      try await Task.sleep(for: .milliseconds(10))
    }
    #expect(harness.recorder.isInvalidated(first))
    #expect(!harness.recorder.isInvalidated(second))
  }

  @Test
  func `measures idle time from when the last request finished`() {
    let harness = Harness()
    let first = harness.request(takingSeconds: 30)
    harness.advance(seconds: 10)
    let second = harness.request()

    #expect(first === second)
  }

  @Test
  func `keeps the session while a request is in flight`() {
    let harness = Harness()
    let stream = harness.idleSession.sessionForNextRequest()
    harness.advance(seconds: 60)
    let duringStream = harness.request()
    harness.idleSession.requestDidFinish()

    #expect(stream === duringStream)
    #expect(harness.sessions.count == 1)
  }

  @Test
  func `starts a new session after invalidateAndCancel`() {
    let harness = Harness()
    let first = harness.request()
    harness.idleSession.invalidateAndCancel()
    let second = harness.request()

    #expect(first !== second)
  }
}
