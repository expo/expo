// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation

extension Date {
  /// The ISO 8601 string with milliseconds, for example `2026-01-02T03:04:05.678Z`. Records use it for
  /// their timestamps, so that events from the same second keep their order and stay distinct.
  var iso8601WithMilliseconds: String {
    return ISO8601Format(.init(includingFractionalSeconds: true))
  }

  /// Parses an ISO 8601 string with or without fractional seconds. The local storage holds both forms:
  /// crash and hang events, and records from older versions of the SDK, have whole seconds.
  init?(iso8601String string: String) {
    let date =
      (try? Date.ISO8601FormatStyle(includingFractionalSeconds: true).parse(string))
      ?? (try? Date.ISO8601FormatStyle().parse(string))
    guard let date else {
      return nil
    }
    self = date
  }
}
