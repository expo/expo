// Copyright 2025-present 650 Industries. All rights reserved.

import Testing

@testable import ExpoObserve

@Suite("ErrorReport")
struct ErrorReportTests {
  @Test
  func `includes the component stack attribute when present`() {
    let report = ErrorReport(
      source: .errorBoundary,
      type: "Error",
      message: "boom",
      stacktrace: "at f (app.js:1:1)",
      componentStack: "at Boom (App.tsx:1:1)",
      isFatal: false
    )

    let attributes = try! #require(report.toLogRecord().attributes?.value as? [String: Any])
    #expect(attributes["expo.error.component_stack"] as? String == "at Boom (App.tsx:1:1)")
    #expect(attributes["expo.error.source"] as? String == "errorBoundary")
  }

  @Test
  func `omits the component stack attribute when absent`() {
    let report = ErrorReport(
      source: .global,
      type: "Error",
      message: "boom",
      stacktrace: "at f (app.js:1:1)",
      componentStack: nil,
      isFatal: false
    )

    let attributes = try! #require(report.toLogRecord().attributes?.value as? [String: Any])
    #expect(attributes.keys.contains("expo.error.component_stack") == false)
  }

  @Test
  func `includes the error code attribute when present`() {
    let report = ErrorReport(
      source: .integration,
      type: "updates.error",
      message: "Failed to download remote update",
      code: "UpdateFailedToLoad",
      isFatal: false
    )

    let attributes = try! #require(report.toLogRecord().attributes?.value as? [String: Any])
    #expect(attributes["expo.error.code"] as? String == "UpdateFailedToLoad")
  }

  @Test
  func `tags a user-reported error with the reportedByUser source at error severity`() {
    let report = ErrorReport(
      source: .reportedByUser,
      type: "TypeError",
      message: "nope",
      stacktrace: "at f (app.js:1:1)",
      isFatal: false
    )
    let record = report.toLogRecord()
    let attributes = try! #require(record.attributes?.value as? [String: Any])
    #expect(attributes["expo.error.source"] as? String == "reportedByUser")
    #expect(attributes["expo.error.is_fatal"] as? Bool == false)
    #expect(record.name == "js.exception")
    #expect(record.severity == .error)
  }

  @Test
  func `tags an integration-reported error with the integration source at error severity`() {
    let report = ErrorReport(
      source: .integration,
      type: "reanimated.error",
      message: "[Reanimated] boom",
      stacktrace: "at f (app.js:1:1)",
      isFatal: false
    )
    let record = report.toLogRecord()
    let attributes = try! #require(record.attributes?.value as? [String: Any])
    #expect(attributes["expo.error.source"] as? String == "integration")
    #expect(record.severity == .error)
  }

  @Test
  func `records the attributes of a reported error on its own record`() throws {
    let report = ErrorReport(
      source: .reportedByUser,
      message: "boom",
      // The JS bridge sends every number as a `Double`.
      attributes: ["api.operation": "syncCart", "http.status": 503.0, "retried": true]
    )

    let record = report.toLogRecord()
    let attributes = try #require(record.attributes?.value as? [String: Any])
    #expect(attributes["api.operation"] as? String == "syncCart")
    #expect(attributes["http.status"] as? Double == 503)
    #expect(attributes["retried"] as? Bool == true)
    #expect(record.droppedAttributesCount == 0)
  }

  @Test
  func `drops reserved attribute keys of a reported error and counts them`() throws {
    let report = ErrorReport(
      source: .reportedByUser,
      message: "boom",
      attributes: ["expo.error.source": "spoofed", "session.id": "spoofed", "screen": "cart"]
    )

    let record = report.toLogRecord()
    let attributes = try #require(record.attributes?.value as? [String: Any])
    #expect(attributes["expo.error.source"] as? String == "reportedByUser")
    #expect(attributes["session.id"] == nil)
    #expect(attributes["screen"] as? String == "cart")
    #expect(record.droppedAttributesCount == 2)
  }

  @Test
  func `drops caller exception keys of a reported error and counts them`() throws {
    let report = ErrorReport(
      source: .reportedByUser,
      type: "TypeError",
      message: "boom",
      attributes: ["exception.type": "X", "exception.message": "spoofed", "exception.context": "kept"]
    )

    let record = report.toLogRecord()
    let attributes = try #require(record.attributes?.value as? [String: Any])
    #expect(attributes["exception.type"] as? String == "TypeError")
    #expect(attributes["exception.message"] as? String == "boom")
    #expect(attributes["exception.context"] as? String == "kept")
    #expect(record.droppedAttributesCount == 2)
  }

  @Test
  func `builds a js exception log from a pending fatal error`() {
    let record = PendingErrorStore.PendingError(
      source: "global",
      type: "Error",
      message: "boom",
      stacktrace: "at f (app.js:1:1)",
      sessionId: "s",
      timestamp: "2026-01-01T00:00:00Z"
    ).toLogRecord()

    #expect(record.name == "js.exception")
    #expect(record.severity == .fatal)
  }
}
