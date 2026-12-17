// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Testing

@testable import ExpoCrypto
@testable import ExpoModulesCore

/// Encrypts with a nonce of a requested length through JavaScript. A length that can't make a nonce
/// must reject the promise with a coded error instead of crashing the app, for example by allocating
/// the nonce before the length is checked.
@Suite("AesNonceLength")
@JavaScriptActor
struct AesNonceLengthTests {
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
      var key = new Uint8Array(32).fill(7);
      var plaintext = new Uint8Array([1, 2, 3, 4, 5]);
      function join(values) {
        return values.join(' ');
      }
      function encryptWithNonceLength(length) {
        return AES.EncryptionKey.import(key).then(function (encryptionKey) {
          return AES.encryptAsync(plaintext, encryptionKey, { nonce: length });
        });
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
      // For errors whose code comes from Expo Modules Core rather than from this module.
      function rejects(promise) {
        return promise.then(
          function () {
            return false;
          },
          function () {
            return true;
          }
        );
      }
      """
    )
  }

  @Test
  func `encryptAsync accepts a nonce length of 1024 bytes`() async throws {
    let result = try await runtime.evalAsync(
      """
      encryptWithNonceLength(1024).then(function (sealedData) {
        return sealedData.iv().then(function (iv) {
          return join([sealedData.ivSize, iv.length]);
        });
      })
      """
    ).ref()
    #expect(try await runtime.execute { try result.take().asString() } == "1024 1024")
  }

  @Test
  func `encryptAsync accepts a nonce length of 12 bytes`() async throws {
    let result = try await runtime.evalAsync(
      "encryptWithNonceLength(12).then(function (sealedData) { return sealedData.ivSize; })"
    ).ref()
    #expect(try await runtime.execute { try result.take().asInt() } == 12)
  }

  @Test
  func `encryptAsync rejects a nonce length of 1025 bytes`() async throws {
    let result = try await runtime.evalAsync("rejectionCode(encryptWithNonceLength(1025))").ref()
    #expect(try await runtime.execute { try result.take().asString() } == "ERR_NONCE_GENERATION_FAILED")
  }

  @Test
  func `encryptAsync rejects a nonce length too large to allocate`() async throws {
    // Without a limit, these lengths reach `Data(count:)`, which can't allocate them and crashes.
    let result = try await runtime.evalAsync(
      """
      Promise.all([
        rejectionCode(encryptWithNonceLength(2 ** 50)),
        rejectionCode(encryptWithNonceLength(2 ** 62)),
      ]).then(join)
      """
    ).ref()
    #expect(
      try await runtime.execute { try result.take().asString() }
        == "ERR_NONCE_GENERATION_FAILED ERR_NONCE_GENERATION_FAILED"
    )
  }

  @Test
  func `encryptAsync rejects a negative nonce length`() async throws {
    let result = try await runtime.evalAsync("rejectionCode(encryptWithNonceLength(-1))").ref()
    #expect(try await runtime.execute { try result.take().asString() } == "ERR_NONCE_GENERATION_FAILED")
  }

  @Test
  func `encryptAsync rejects a nonce length below 12 bytes`() async throws {
    // AES-GCM in CryptoKit needs a nonce of at least 12 bytes. The length 1.5 rounds to 2.
    let result = try await runtime.evalAsync(
      """
      Promise.all([
        rejectionCode(encryptWithNonceLength(0)),
        rejectionCode(encryptWithNonceLength(11)),
        rejectionCode(encryptWithNonceLength(1.5)),
      ]).then(join)
      """
    ).ref()
    #expect(
      try await runtime.execute { try result.take().asString() }
        == "ERR_ENCRYPTION_FAILED ERR_ENCRYPTION_FAILED ERR_ENCRYPTION_FAILED"
    )
  }

  @Test
  func `encryptAsync rejects a nonce length that isn't a finite number`() async throws {
    let result = try await runtime.evalAsync(
      """
      Promise.all([
        rejects(encryptWithNonceLength(NaN)),
        rejects(encryptWithNonceLength(Infinity)),
        rejects(encryptWithNonceLength(-Infinity)),
      ]).then(join)
      """
    ).ref()
    #expect(try await runtime.execute { try result.take().asString() } == "true true true")
  }
}
