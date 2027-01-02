// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation

/// A pre-serialized UTF-8 JSON payload that crosses the JavaScript boundary through the runtime's
/// JSON parser instead of dynamic dictionary bridging.
///
/// Use `RawJSON` when native code already holds JSON bytes or text (such as a bundled config file
/// or server manifest) or wants to avoid walking untyped `[String: Any]` dictionaries on hot paths.
/// It works with `@JS`, `@JS(.cached)`, `@Record`, `@Union`, and `Optional`.
///
/// `Equatable` and `Hashable` compare the raw UTF-8 `data` bytes rather than semantic JSON equality.
public struct RawJSON: Hashable, Sendable {
  /// The UTF-8 encoded JSON bytes.
  public let data: Data

  /// Creates a `RawJSON` value from UTF-8 encoded JSON bytes.
  public init(data: Data) {
    self.data = data
  }

  /// Creates a `RawJSON` value from a JSON string.
  public init(_ string: String) {
    self.data = Data(string.utf8)
  }

  /// Creates a `RawJSON` value by serializing a Foundation JSON object (such as `[String: Any]`
  /// or `[Any]`).
  ///
  /// Runs `NSJSONSerialization` inside Objective-C `@try/@catch` so non-JSON values (such as
  /// `Double.nan`, `URL`, `Date`, or unsupported top-level fragments) throw an error with the
  /// underlying reason instead of aborting.
  public init(
    jsonObject: Any,
    options: JSONSerialization.WritingOptions = .withoutEscapingSlashes
  ) throws {
    do {
      self.data = try EXUtilities.data(withJSONObject: jsonObject, options: options)
    } catch {
      throw RawJSONInvalidObjectException(error)
    }
  }

  /// Creates a `RawJSON` value by encoding an `Encodable` value with `encoder`.
  /// Formatting options (such as `.withoutEscapingSlashes`) follow the provided `JSONEncoder`.
  public init<T: Encodable>(encoding value: T, encoder: JSONEncoder = JSONEncoder()) throws {
    self.data = try encoder.encode(value)
  }

  /// The JSON payload decoded as a UTF-8 string, or `nil` if `data` is not valid UTF-8.
  public var string: String? {
    return String(data: data, encoding: .utf8)
  }
}

internal final class RawJSONInvalidObjectException: GenericException<String>, LocalizedError, @unchecked Sendable {
  init(
    _ error: Error,
    file: String = #fileID,
    line: UInt = #line,
    function: String = #function
  ) {
    super.init(error.localizedDescription, file: file, line: line, function: function)
  }

  override var reason: String {
    return "Cannot serialize object to RawJSON: \(param)"
  }

  var errorDescription: String? {
    return reason
  }
}

internal final class RawJSONNotSerializableException: Exception, LocalizedError, @unchecked Sendable {
  override var reason: String {
    return "JavaScript value cannot be serialized to JSON"
  }

  var errorDescription: String? {
    return reason
  }
}
