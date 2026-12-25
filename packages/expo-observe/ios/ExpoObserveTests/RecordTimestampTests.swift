import Foundation
import Testing

@testable import ExpoObserve

@Suite("Record timestamps")
struct RecordTimestampTests {
  @Test
  func `default timestamps of metrics include milliseconds`() {
    #expect(hasMilliseconds(Metric(category: .appStartup, name: "timeToInteractive", value: 1).timestamp))
    #expect(hasMilliseconds(JsMetric().timestamp))
    #expect(hasMilliseconds(SessionMetricInput().timestamp))
  }

  @Test
  func `timestamps of errors include milliseconds`() {
    let report = ErrorReport(message: "boom")

    #expect(hasMilliseconds(report.toLogRecord().timestamp))
    #expect(hasMilliseconds(report.toPendingError(sessionId: "session").timestamp))
  }

  private func hasMilliseconds(_ timestamp: String) -> Bool {
    return timestamp.range(of: #"\.\d{3}Z$"#, options: .regularExpression) != nil
  }
}
