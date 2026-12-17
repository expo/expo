// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Testing

@testable import ExpoCrypto
@testable import ExpoModulesCore

/// Imports AES keys from hex strings through JavaScript. Invalid hex must reject the promise with a
/// coded error instead of crashing the app or importing a key from only the valid pairs.
@Suite("AesKeyHexImport")
@JavaScriptActor
struct AesKeyHexImportTests {
  let appContext: AppContext
  let runtime: ExpoRuntime

  init() throws {
    appContext = TestAppContext()
    runtime = try appContext.runtime
    appContext.moduleRegistry.register(
      holder: ModuleHolder(
        appContext: appContext,
        module: AesCryptoModule(appContext: appContext),
        name: "ExpoCryptoAES"
      )
    )
    _ = try runtime.eval(
      """
      var AES = expo.modules.ExpoCryptoAES;
      function hex(bytes) {
        return Array.from(bytes, function (byte) {
          return byte.toString(16).padStart(2, '0');
        }).join('');
      }
      function join(values) {
        return values.join(' ');
      }
      function importHex(string) {
        return AES.EncryptionKey.import(string, 'hex');
      }
      // Resolves to the code of the error that rejects the promise, or to 'resolved'.
      function rejectionCode(promise) {
        return promise.then(
          function () {
            return 'resolved';
          },
          function (error) {
            return String(error.code);
          }
        );
      }
      """
    )
  }

  @Test
  func `import rejects a hex key without valid pairs`() async throws {
    let result = try await runtime.evalAsync("rejectionCode(importHex('zz'))").ref()
    #expect(try await runtime.execute { try result.take().asString() } == "ERR_INVALID_KEY_FORMAT")
  }

  @Test
  func `import rejects an empty hex key`() async throws {
    let result = try await runtime.evalAsync(
      "Promise.all([rejectionCode(importHex('')), rejectionCode(importHex('0x'))]).then(join)"
    ).ref()
    #expect(try await runtime.execute { try result.take().asString() } == "ERR_INVALID_KEY_SIZE ERR_INVALID_KEY_SIZE")
  }

  @Test
  func `import rejects a hex key with one invalid pair among valid pairs`() async throws {
    // Without the invalid pair, the valid pairs make a 16-byte key, so dropping the invalid pair
    // would import a key that the caller never gave.
    let result = try await runtime.evalAsync(
      """
      Promise.all([
        rejectionCode(importHex('\(Fixture.validPairs)zz')),
        rejectionCode(importHex('\(Fixture.validPairs)ＦＦ')),
      ]).then(join)
      """
    ).ref()
    #expect(
      try await runtime.execute { try result.take().asString() } == "ERR_INVALID_KEY_FORMAT ERR_INVALID_KEY_FORMAT"
    )
  }

  @Test
  func `import rejects a hex key with a signed pair`() async throws {
    // `UInt8("+f", radix: 16)` and `UInt8("-0", radix: 16)` parse, so a sign must be rejected
    // before the pairs are parsed.
    let result = try await runtime.evalAsync(
      """
      Promise.all([
        rejectionCode(importHex('+f\(Fixture.fifteenPairs)')),
        rejectionCode(importHex('-0\(Fixture.fifteenPairs)')),
      ]).then(join)
      """
    ).ref()
    #expect(
      try await runtime.execute { try result.take().asString() } == "ERR_INVALID_KEY_FORMAT ERR_INVALID_KEY_FORMAT"
    )
  }

  @Test
  func `import rejects a hex key of odd length`() async throws {
    let result = try await runtime.evalAsync("rejectionCode(importHex('\(Fixture.validPairs)0'))").ref()
    #expect(try await runtime.execute { try result.take().asString() } == "ERR_INVALID_KEY_FORMAT")
  }

  @Test
  func `import accepts a mixed-case hex key with and without the 0x prefix`() async throws {
    let result = try await runtime.evalAsync(
      """
      Promise.all([importHex('\(Fixture.mixedCaseKey)'), importHex('0x\(Fixture.mixedCaseKey)')]).then(function (keys) {
        return Promise.all(keys.map(function (encryptionKey) {
          return encryptionKey.bytes().then(hex);
        }));
      }).then(join)
      """
    ).ref()
    let expected = Fixture.mixedCaseKey.lowercased()
    #expect(try await runtime.execute { try result.take().asString() } == "\(expected) \(expected)")
  }
}

private enum Fixture {
  /// 16 valid bytes, the length of an AES-128 key.
  static let validPairs = String(repeating: "07", count: 16)
  static let fifteenPairs = String(repeating: "07", count: 15)
  /// 16 bytes with both letter cases and bytes above 0x7f.
  static let mixedCaseKey = String(repeating: "00ff7fA0", count: 4)
}
