// Copyright 2025-present 650 Industries. All rights reserved.

import Foundation

let jsExceptionLogName = "js.exception"

/// The OTel exception keys the SDK sets on every `js.exception` event. Caller attributes can't use them.
let exceptionAttributeKeys: Set<String> = ["exception.type", "exception.message", "exception.stacktrace"]

/// An unhandled JavaScript error forwarded from the JS-side `global.ErrorUtils` handler. Recorded as
/// a `js.exception` log event following OpenTelemetry's exception conventions.
struct ErrorReport {
  var source: Source = .global
  var type: String?
  var message: String = ""
  var stacktrace: String?
  var componentStack: String?
  var isFatal: Bool = false
  var attributes: [String: Any]?

  /// How the error was captured. A closed set so the `expo.error.source` attribute stays consistent.
  enum Source: String, CaseIterable {
    case global
    case errorBoundary
    case reportedByUser
    case integration
  }

  /// Builds the `js.exception` log event for the live path.
  func toLogRecord() -> LogRecord {
    return makeExceptionLogRecord(
      source: source.rawValue,
      type: type,
      message: message,
      stacktrace: stacktrace,
      componentStack: componentStack,
      isFatal: isFatal,
      callerAttributes: attributes
    )
  }

  /// Snapshots this report for durable on-disk storage, capturing the session it belongs to and the
  /// time it happened (both resolved now, since by drain time the main session has rotated).
  ///
  /// Only fatal errors are persisted, and those come from the global handler, which has no React
  /// component stack, so `componentStack` isn't carried through this path.
  func toPendingError(sessionId: String) -> PendingErrorStore.PendingError {
    return PendingErrorStore.PendingError(
      source: source.rawValue,
      type: type,
      message: message,
      stacktrace: stacktrace,
      sessionId: sessionId,
      timestamp: Date.now.iso8601WithMilliseconds
    )
  }
}

extension PendingErrorStore.PendingError {
  /// Builds the `js.exception` log event for a fatal error ingested from disk on the next launch, using
  /// the session and timestamp captured at fatal time.
  func toLogRecord() -> LogRecord {
    return makeExceptionLogRecord(
      source: source,
      type: type,
      message: message,
      stacktrace: stacktrace,
      componentStack: nil,
      isFatal: isFatal ?? true,
      code: code,
      integration: integration,
      timestamp: timestamp
    )
  }
}

/// Builds a `js.exception` log event following OpenTelemetry's exception-in-logs convention. The error
/// rides as `exception.*` attributes, while `expo.error.*` carries the bits OTel has no field for (the
/// capture source and whether the error was fatal). Fatal errors log at `fatal` severity, the rest at
/// `error`. Shared by the live and ingested-fatal paths so both events keep the same shape.
///
/// Absent `type`/`stacktrace` are kept as explicit `null` rather than omitted (the boxed optionals
/// encode as JSON `null`), so every `js.exception` event carries the same attribute keys. The React
/// component stack only exists for error-boundary captures, so `expo.error.component_stack` is
/// omitted entirely when absent rather than logged as `null` on every event. The same applies to
/// `expo.error.code` and `expo.integration.name`.
func makeExceptionLogRecord(
  source: String,
  type: String?,
  message: String,
  stacktrace: String?,
  componentStack: String?,
  isFatal: Bool,
  callerAttributes: [String: Any]? = nil,
  code: String? = nil,
  integration: String? = nil,
  timestamp: String = Date.now.iso8601WithMilliseconds
) -> LogRecord {
  let sanitized = sanitizeLogEventAttributes(
    callerAttributes,
    source: "reportError",
    extraReservedKeys: exceptionAttributeKeys
  )
  var attributes = sanitized.attributes ?? [:]
  attributes["expo.error.source"] = source
  attributes["expo.error.is_fatal"] = isFatal
  attributes["exception.type"] = type as Any
  attributes["exception.message"] = message
  attributes["exception.stacktrace"] = stacktrace as Any
  if let componentStack {
    attributes["expo.error.component_stack"] = componentStack
  }
  if let code {
    attributes["expo.error.code"] = code
  }
  if let integration {
    attributes[integrationNameAttributeKey] = integration
  }
  return LogRecord(
    name: jsExceptionLogName,
    attributes: attributes,
    droppedAttributesCount: sanitized.droppedCount,
    severity: isFatal ? .fatal : .error,
    timestamp: timestamp
  )
}
