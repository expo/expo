// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoModulesTestCore

@Suite("TestJavaScriptThread")
struct TestJavaScriptThreadTests {
  private final class Token {}

  /// The thread has to drop its reference to the operation before it wakes the caller. Otherwise
  /// `withoutActuallyEscaping` in `runAndWait` can still see that reference when it returns and
  /// traps with "closure argument was escaped in withoutActuallyEscaping block".
  @Test func `runAndWait releases the operation before it returns`() {
    let thread = TestJavaScriptThread()
    defer { thread.stopWhenIdle() }

    var leaked = 0
    for _ in 0..<20_000 {
      var token = Token()
      thread.runAndWait { [token] in
        withExtendedLifetime(token) {}
      }
      if !isKnownUniquelyReferenced(&token) {
        leaked += 1
      }
    }
    #expect(leaked == 0)
  }

  /// The runtime may dispatch to the thread after its test app context is gone, for example when a
  /// value is released on another thread. The thread drops that work and releases it, so that
  /// `execute` throws instead of waiting forever.
  @Test func `drops and releases operations scheduled after it stopped`() {
    let thread = TestJavaScriptThread()
    thread.stopWhenIdle()

    weak var weakToken: Token?
    var didRun = false
    do {
      let token = Token()
      weakToken = token
      thread.schedule { [token] in
        withExtendedLifetime(token) {}
        didRun = true
      }
    }
    #expect(weakToken == nil)
    #expect(didRun == false)
  }

  /// `pause()` waits for the operation that is running. The operations scheduled while the thread is
  /// paused stay in the queue until `resume()`.
  @Test func `pause keeps the scheduled operations until resume`() {
    let thread = TestJavaScriptThread()
    defer { thread.stopWhenIdle() }

    let started = DispatchSemaphore(value: 0)
    var log: [String] = []
    thread.schedule {
      started.signal()
      Thread.sleep(forTimeInterval: 0.05)
      log.append("running")
    }
    started.wait()
    thread.pause()
    #expect(log == ["running"])

    thread.schedule {
      log.append("scheduled while paused")
    }
    Thread.sleep(forTimeInterval: 0.05)
    #expect(log == ["running"])

    thread.resume()
    thread.runAndWait {}
    #expect(log == ["running", "scheduled while paused"])
  }
}
