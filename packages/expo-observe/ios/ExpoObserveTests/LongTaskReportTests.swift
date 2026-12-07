// Copyright 2025-present 650 Industries. All rights reserved.

import Testing

@testable import ExpoObserve

@Suite("LongTaskReport")
struct LongTaskReportTests {
  @Test
  func `records a js.long_task warning with its duration`() throws {
    let record = longTaskLogRecord(durationMs: 812.5)
    let attributes = try #require(record.attributes?.value as? [String: Any])

    #expect(record.name == "js.long_task")
    #expect(record.severity == .warn)
    #expect(attributes.count == 1)
    #expect(attributes["expo.long_task.duration_ms"] as? Double == 812.5)
  }
}
