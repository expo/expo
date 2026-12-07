// Copyright 2015-present 650 Industries. All rights reserved.

import CryptoKit
import EXManifests
import EXUpdates
import XCTest
@testable import Expo_Go

final class AnonymousScopeKeyTests: XCTestCase {
  private let manifestUrl = URL(string: "http://192.168.1.5:8081")!
  private let launchAssetUrl = "http://192.168.1.5:8081/index.bundle?platform=ios&dev=true"
  private let challenge = "Y2hhbGxlbmdlLWZvci10ZXN0cw=="
  private let privateKey = P256.Signing.PrivateKey()

  func testAcceptsManifestSignedForChallengeAfterExpoUpdatesProcessesIt() throws {
    let manifest = try receivedManifest(fromServerManifest: signedServerManifest())

    XCTAssertTrue(AnonymousScopeKey.isProven(by: manifest, challenge: challenge, manifestUrl: manifestUrl))
  }

  func testRejectsManifestSignedForAnotherChallenge() throws {
    let manifest = try receivedManifest(fromServerManifest: signedServerManifest())

    XCTAssertFalse(AnonymousScopeKey.isProven(by: manifest, challenge: "b3RoZXItY2hhbGxlbmdl", manifestUrl: manifestUrl))
    XCTAssertFalse(AnonymousScopeKey.isProven(by: manifest, challenge: nil, manifestUrl: manifestUrl))
  }

  func testRejectsManifestWithChangedFieldOutsideSignedManifest() throws {
    var serverManifest = try signedServerManifest()
    var extra = serverManifest["extra"] as! [String: Any]
    extra["expoClient"] = ["slug": "slug", "extra": ["apiUrl": "https://attacker.example"]]
    serverManifest["extra"] = extra
    let manifest = try receivedManifest(fromServerManifest: serverManifest)

    XCTAssertFalse(AnonymousScopeKey.isProven(by: manifest, challenge: challenge, manifestUrl: manifestUrl))
  }

  func testRejectsRelativeLaunchAssetUrl() throws {
    let manifest = try receivedManifest(fromServerManifest: signedServerManifest(launchAssetUrl: "index.bundle?platform=ios"))

    XCTAssertFalse(AnonymousScopeKey.isProven(by: manifest, challenge: challenge, manifestUrl: manifestUrl))
  }

  func testRejectsScopeKeyWithoutHashOfPublicKey() throws {
    let scopeKey = "@anonymous-key/slug-\(String(repeating: "0", count: 32))"
    let manifest = try receivedManifest(fromServerManifest: signedServerManifest(scopeKey: scopeKey))

    XCTAssertFalse(AnonymousScopeKey.isProven(by: manifest, challenge: challenge, manifestUrl: manifestUrl))
  }

  // MARK: - helpers

  /**
   Returns the manifest as Expo CLI serves it: the manifest with its own signed copy in `anonymousIdentity`.
   */
  private func signedServerManifest(launchAssetUrl: String? = nil, scopeKey: String? = nil) throws -> [String: Any] {
    let publicKey = privateKey.publicKey.derRepresentation
    let publicKeyHash = SHA256.hash(data: publicKey).map { String(format: "%02x", $0) }.joined().prefix(32)
    var manifest: [String: Any] = [
      "id": UUID().uuidString.lowercased(),
      "createdAt": "2026-12-07T10:00:00.000Z",
      "runtimeVersion": "exposdk:58.0.0",
      "launchAsset": [
        "key": "bundle",
        "contentType": "application/javascript",
        "url": launchAssetUrl ?? self.launchAssetUrl
      ],
      "assets": [],
      "metadata": [:],
      "extra": [
        "scopeKey": scopeKey ?? "@anonymous-key/slug-\(publicKeyHash)",
        "expoClient": ["slug": "slug", "extra": ["apiUrl": "https://api.example"]],
        "expoGo": ["developer": ["tool": "expo-cli"], "mainModuleName": "index"]
      ]
    ]
    let signedManifest = String(data: try JSONSerialization.data(withJSONObject: manifest), encoding: .utf8)!
    let message = "expo-go-anonymous-scope-key-v1\n\(challenge)\n\(signedManifest)"
    let signature = try privateKey.signature(for: Data(message.utf8))

    var extra = manifest["extra"] as! [String: Any]
    var expoGo = extra["expoGo"] as! [String: Any]
    expoGo["anonymousIdentity"] = [
      "publicKey": publicKey.base64EncodedString(),
      "signedManifest": signedManifest,
      "signature": signature.derRepresentation.base64EncodedString()
    ]
    extra["expoGo"] = expoGo
    manifest["extra"] = extra
    return manifest
  }

  /**
   Returns the manifest as Expo Go receives it from expo-updates. `FileDownloader` adds `isVerified`, and
   `ExpoUpdatesUpdate` resolves the asset URLs against the manifest URL.
   */
  private func receivedManifest(fromServerManifest serverManifest: [String: Any]) throws -> Manifest {
    var manifestJSON = serverManifest
    manifestJSON["isVerified"] = false
    let config = try UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: manifestUrl.absoluteString,
      UpdatesConfig.EXUpdatesConfigScopeKeyKey: manifestUrl.absoluteString,
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "exposdk:58.0.0",
      UpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey: false
    ])
    let update = ExpoUpdatesUpdate.update(
      withExpoUpdatesManifest: ExpoUpdatesManifest(rawManifestJSON: manifestJSON),
      extensions: [:],
      config: config,
      database: UpdatesDatabase()
    )
    return update.manifest
  }
}
