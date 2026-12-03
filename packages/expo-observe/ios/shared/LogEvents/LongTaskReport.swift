// Copyright 2025-present 650 Industries. All rights reserved.

let longTaskLogName = "js.long_task"

/// A task that blocked the JavaScript thread for `durationMs`, reported by the JS long task observer.
func longTaskLogRecord(durationMs: Double) -> LogRecord {
  return LogRecord(
    name: longTaskLogName,
    attributes: ["expo.long_task.duration_ms": durationMs],
    severity: .warn
  )
}
