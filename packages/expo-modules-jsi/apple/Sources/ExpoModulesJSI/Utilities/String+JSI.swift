// Copyright 2026-present 650 Industries. All rights reserved.

internal import ExpoModulesJSI_Cxx
import Foundation
internal import jsi

extension String {
  /// Builds a Swift `String` from a `jsi::String` by reading the engine's internal representation
  /// through `getStringData`, without materializing a `std::string` first.
  ///
  /// Hermes stores strings as either ASCII bytes or UTF-16 code units and hands over whichever it
  /// has, chunk by chunk (only rope strings arrive in several chunks). ASCII bytes are valid UTF-8 and
  /// are copied as-is with no validation. UTF-16 is transcoded to UTF-8 by `transcodedString(fromUTF16:)`,
  /// which is several times cheaper than letting the engine produce UTF-8 through `utf8()` and
  /// validating it again in Swift. UTF-16 that holds only ASCII is not transcoded: its code units are
  /// narrowed to bytes, see `asciiString(fromUTF16:)`.
  internal init(jsiString: borrowing facebook.jsi.String, in runtime: facebook.jsi.IRuntime) {
    var result = ""
    withUnsafeMutablePointer(to: &result) { resultPtr in
      // Goes through the `expo.getStringData` wrapper rather than the runtime method: on RN older
      // than 0.86 (e.g. react-native-macos 0.81) `Runtime::getStringData` is protected, so Swift
      // cannot call it directly.
      expo.getStringData(runtime, jsiString, UnsafeMutableRawPointer(resultPtr), appendEngineStringChunk)
    }
    self = result
  }

  /// Builds a Swift `String` from a string `jsi::Value` the same way as `init(jsiString:in:)`, but
  /// without the `jsi::String` that `value.getString(runtime)` would clone for it.
  internal init(jsiStringValue: borrowing facebook.jsi.Value, in runtime: facebook.jsi.IRuntime) {
    self = jsiStringValue.withBorrowedString { String(jsiString: $0, in: runtime) }
  }

  /// Builds a Swift `String` from a `jsi::PropNameID` the same way as `init(jsiString:in:)`, reading
  /// the engine's internal representation without materializing a `std::string` first.
  internal init(jsiPropNameID: borrowing facebook.jsi.PropNameID, in runtime: facebook.jsi.IRuntime) {
    var result = ""
    withUnsafeMutablePointer(to: &result) { resultPtr in
      expo.getPropNameIdData(runtime, jsiPropNameID, UnsafeMutableRawPointer(resultPtr), appendEngineStringChunk)
    }
    self = result
  }

  /// Builds a `jsi::PropNameID` from the string's UTF-8 bytes. This is how every String-keyed
  /// property API turns its name into a key: JSI's `const char*` overloads treat the bytes as ASCII
  /// and would mangle any non-ASCII name.
  internal func toJSIPropNameID(in runtime: facebook.jsi.IRuntime) -> facebook.jsi.PropNameID {
    // The result leaves the closure through an optional because it has to be a `Copyable` type.
    var propNameID: facebook.jsi.PropNameID? = nil
    withJSIUTF8 { utf8, count in
      propNameID = facebook.jsi.PropNameID.forUtf8(runtime, utf8, count)
    }
    return propNameID.take()!
  }

  /// Calls `body` with the string's UTF-8 bytes, for the engine calls that create a string from a pointer
  /// and a length. The engine copies the bytes right away, so they're read straight from the string's
  /// storage, with no `std::string` in between.
  ///
  /// The count is in UTF-8 *bytes*, which the engine calls need; `String.count` would be wrong here
  /// because it counts grapheme clusters (e.g. `"café"` reports 4 for 5 UTF-8 bytes). The pointer is
  /// never null: an empty string may have no storage, and any non-null pointer works with a zero count.
  internal func withJSIUTF8(_ body: (_ utf8: UnsafePointer<UInt8>, _ count: Int) -> Void) {
    // `withUTF8` is mutating (it makes a bridged string contiguous first), hence the local copy. Native
    // strings are already contiguous and pay nothing.
    var string = self
    string.withUTF8 { utf8 in
      body(utf8.baseAddress ?? UnsafePointer(bitPattern: 1)!, utf8.count)
    }
  }
}

/// Callback for `getStringData`. `ctx` points at the Swift `String` being built; each call appends
/// one chunk of the engine's internal representation to it.
private func appendEngineStringChunk(ctx: UnsafeMutableRawPointer?, ascii: Bool, data: UnsafeRawPointer?, count: Int) {
  guard count > 0, let data else {
    // An empty chunk adds nothing to the result. Guarding here also keeps the pointer
    // arithmetic below free of optionals on both paths.
    return
  }
  let out = ctx!.assumingMemoryBound(to: String.self)
  let chunk: String
  if ascii {
    let bytes = UnsafeBufferPointer(start: data.assumingMemoryBound(to: UInt8.self), count: count)
    // `String(decoding:as:)` re-validates bytes the engine already guarantees to be ASCII, but it
    // builds short strings inline. `String(unsafeUninitializedCapacity:)` always allocates heap
    // storage first, which measured 5 to 10 ns slower for 6 and 22 byte strings.
    chunk = String(decoding: bytes, as: UTF8.self)
  } else {
    let units = UnsafeBufferPointer(start: data.assumingMemoryBound(to: UInt16.self), count: count)
    if let ascii = asciiString(fromUTF16: units) {
      chunk = ascii
    } else {
      chunk = transcodedString(fromUTF16: units)
    }
  }
  if out.pointee.isEmpty {
    out.pointee = chunk
  } else {
    out.pointee += chunk
  }
}

/// Returns a string with the code units of `units` narrowed to bytes when every unit is ASCII, or nil
/// otherwise. Engines can hand over ASCII-only text as UTF-16: Hermes does for slices of a UTF-16
/// string and for the results of some built-ins (such as `repeat`, `padEnd` and `join`), and the
/// default JSI implementation of `getStringData` always does. Narrowing with NEON is much cheaper
/// than transcoding. The check runs first, so text with a non-ASCII unit does not pay for an
/// allocation.
private func asciiString(fromUTF16 units: UnsafeBufferPointer<UInt16>) -> String? {
  let base = units.baseAddress!
  let count = units.count
  guard expo.isAsciiUtf16(base, count) else {
    return nil
  }
  return String(unsafeUninitializedCapacity: count) { buffer in
    expo.narrowUtf16(base, count, buffer.baseAddress!)
    return count
  }
}

/// Returns the UTF-8 string of `units`, which hold at least one non-ASCII unit. Unpaired surrogates
/// become U+FFFD. The units are transcoded into a temporary buffer (with NEON on Arm), which is copied
/// into a string of the exact size. On OS versions with `UTF8Span`, the copy skips the UTF-8 validation that
/// `String(decoding:as:)` does, because the transcoder only writes valid UTF-8.
private func transcodedString(fromUTF16 units: UnsafeBufferPointer<UInt16>) -> String {
  return withUnsafeTemporaryAllocation(of: UInt8.self, capacity: units.count * 3 + 16) { buffer in
    let count = expo.transcodeUtf16ToUtf8(units.baseAddress!, units.count, buffer.baseAddress!)
    let utf8 = UnsafeBufferPointer(rebasing: buffer[..<count])
    if #available(macOS 26.0, iOS 26.0, watchOS 26.0, tvOS 26.0, *) {
      return String(copying: UTF8Span(unchecked: utf8.span))
    }
    return String(decoding: utf8, as: UTF8.self)
  }
}
