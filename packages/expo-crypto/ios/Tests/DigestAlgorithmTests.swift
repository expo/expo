// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesTestCore
import Testing

@testable import ExpoCrypto
@testable import ExpoModulesCore

/// Calls the digest functions from JavaScript with each algorithm. iOS must accept the same
/// algorithms as `CryptoDigestAlgorithm` in JavaScript, and the error for any other algorithm must
/// list only those.
@Suite("DigestAlgorithm")
@JavaScriptActor
struct DigestAlgorithmTests {
  let appContext: AppContext
  let runtime: ExpoRuntime

  init() throws {
    appContext = TestAppContext()
    runtime = try appContext.runtime
    appContext.moduleRegistry.register(
      holder: ModuleHolder(
        appContext: appContext,
        module: CryptoModule(appContext: appContext),
        name: "ExpoCrypto"
      )
    )
    _ = try runtime.eval(
      """
      var Crypto = expo.modules.ExpoCrypto;
      var options = { encoding: 'hex' };
      var data = new Uint8Array([0x61, 0x62, 0x63]); // "abc"
      function hex(bytes) {
        return Array.from(bytes, function (byte) {
          return byte.toString(16).padStart(2, '0');
        }).join('');
      }
      function join(values) {
        return values.join(' ');
      }
      // The native `digest` writes the whole digest into `output`, so `output` must be large enough.
      function digestBytes(algorithm, length) {
        var output = new Uint8Array(length);
        Crypto.digest(algorithm, output, data);
        return hex(output);
      }
      // Resolves to the code and the message of the error that rejects the promise, or to 'resolved'.
      function rejection(promise) {
        return promise.then(
          function () {
            return 'resolved';
          },
          function (error) {
            return String(error.code) + ' | ' + String(error.message);
          }
        );
      }
      // Returns the code and the message of the error that the callback throws, or 'returned'.
      function thrown(callback) {
        try {
          callback();
          return 'returned';
        } catch (error) {
          return String(error.code) + ' | ' + String(error.message);
        }
      }
      """
    )
  }

  // Digests of "abc" from `openssl dgst`. openssl has no MD2, so MD2 is checked by its length only.
  static let digestsOfAbc: [(algorithm: String, hex: String)] = [
    ("MD4", "a448017aaf21d8525fc10ae87aa6729d"),
    ("MD5", "900150983cd24fb0d6963f7d28e17f72"),
    ("SHA-1", "a9993e364706816aba3e25717850c26c9cd0d89d"),
    ("SHA-256", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"),
    (
      "SHA-384",
      "cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7"
    ),
    (
      "SHA-512",
      "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f"
    ),
  ]

  @Test(arguments: digestsOfAbc)
  func `digestStringAsync gives the known digest`(algorithm: String, hex: String) async throws {
    let result = try await runtime.evalAsync(
      "Crypto.digestStringAsync('\(algorithm)', 'abc', options)"
    ).ref()
    #expect(try await runtime.execute { try result.take().asString() } == hex)
  }

  @Test(arguments: digestsOfAbc)
  func `digestString gives the known digest`(algorithm: String, hex: String) throws {
    #expect(try runtime.eval("Crypto.digestString('\(algorithm)', 'abc', options)").asString() == hex)
  }

  @Test(arguments: digestsOfAbc)
  func `digest gives the known digest`(algorithm: String, hex: String) throws {
    let length = hex.count / 2
    #expect(try runtime.eval("digestBytes('\(algorithm)', \(length))").asString() == hex)
  }

  @Test
  func `MD2 gives a 128-bit digest`() async throws {
    let result = try await runtime.evalAsync(
      """
      Crypto.digestStringAsync('MD2', 'abc', options).then(function (digest) {
        return join([digest.length, Crypto.digestString('MD2', 'abc', options).length]);
      })
      """
    ).ref()
    #expect(try await runtime.execute { try result.take().asString() } == "32 32")
    #expect(try runtime.eval("digestBytes('MD2', 16).length").asInt() == 32)
  }

  @Test
  func `digestStringAsync rejects an unknown algorithm with an error that lists the supported ones`() async throws {
    let result = try await runtime.evalAsync(
      "rejection(Crypto.digestStringAsync('SHA-999', 'abc', options))"
    ).ref()
    let error = try await runtime.execute { try result.take().asString() }
    #expect(error.contains("SHA-256"))
    #expect(!error.contains("SHA-224"))
  }

  @Test
  func `digestString throws an error for an unknown algorithm that lists the supported ones`() throws {
    let error = try runtime.eval("thrown(function () { Crypto.digestString('SHA-999', 'abc', options); })")
      .asString()
    #expect(error.contains("SHA-256"))
    #expect(!error.contains("SHA-224"))
  }

  @Test
  func `digest throws an error for an unknown algorithm that lists the supported ones`() throws {
    let error = try runtime.eval("thrown(function () { digestBytes('SHA-999', 64); })").asString()
    #expect(error.contains("SHA-256"))
    #expect(!error.contains("SHA-224"))
  }

  @Test
  func `SHA-224 is rejected, as CryptoDigestAlgorithm does not have it`() async throws {
    let result = try await runtime.evalAsync(
      "rejection(Crypto.digestStringAsync('SHA-224', 'abc', options))"
    ).ref()
    #expect(try await runtime.execute { try result.take().asString() }.hasPrefix("ERR_ENUM_NO_SUCH_VALUE"))
    #expect(
      try runtime.eval("thrown(function () { Crypto.digestString('SHA-224', 'abc', options); })")
        .asString().hasPrefix("ERR_ENUM_NO_SUCH_VALUE")
    )
    // 28 bytes is the SHA-224 digest length, so a `digest` that accepts SHA-224 doesn't write past the output.
    #expect(
      try runtime.eval("thrown(function () { digestBytes('SHA-224', 28); })").asString()
        .hasPrefix("ERR_ENUM_NO_SUCH_VALUE")
    )
  }
}
