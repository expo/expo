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

  @Test
  func `timestamps of integration errors that are saved for the next launch include milliseconds`() {
    let error = AppMetrics.pendingIntegrationError(
      integration: "expo-updates",
      type: "updates.error",
      message: "boom",
      stacktrace: nil,
      code: nil,
      sessionId: "session"
    )

    #expect(hasMilliseconds(error.timestamp))
    #expect(error.isFatal == false)
    #expect(error.sessionId == "session")
  }

  private func hasMilliseconds(_ timestamp: String) -> Bool {
    return timestamp.range(of: #"\.\d{3}Z$"#, options: .regularExpression) != nil
  }
}
