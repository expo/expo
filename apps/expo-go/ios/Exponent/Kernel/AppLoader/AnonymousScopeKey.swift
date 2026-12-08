// Copyright 2015-present 650 Industries. All rights reserved.

import CryptoKit
import EXManifests
import Foundation

/**
 Checks the scope key of a project without an owner. Expo CLI puts a hash of its public key in the scope key,
 and signs the full manifest together with a challenge that Expo Go sends in the manifest request. So another
 server can neither claim the scope key nor reuse an old manifest.
 Expo CLI has the same constants in `packages/@expo/cli/src/utils/anonymousScopeKey.ts`.
 */
@objc(EXAnonymousScopeKey)
final class AnonymousScopeKey: NSObject {
  @objc static let challengeHeader = "Expo-Anonymous-Scope-Key-Challenge"
  private static let prefix = "@anonymous-key/"
  private static let signedMessagePrefix = "expo-go-anonymous-scope-key-v1"
  private static let publicKeyHashLength = 32

  /**
   Returns a new random challenge for one app load. Expo Go sends it with each request of that load, and
   expo-updates stores it with the update.
   */
  @objc static func createChallenge() -> String {
    return SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }.base64EncodedString()
  }

  /**
   Returns whether the manifest has an `@anonymous-key/` scope key, which is valid only with a proof from
   `isProven(by:challenge:manifestUrl:)`.
   */
  @objc static func isClaimed(by manifest: Manifest) -> Bool {
    return manifest.scopeKey().hasPrefix(prefix)
  }

  /**
   Returns whether the manifest has a valid signature of the challenge and of the full manifest, and the scope key
   has the hash of the public key that made the signature.
   */
  @objc static func isProven(by manifest: Manifest, challenge: String?, manifestUrl: URL) -> Bool {
    guard isClaimed(by: manifest),
      let challenge,
      let slug = manifest.slug(),
      let identity = manifest.expoGoConfigRootObject()?["anonymousIdentity"] as? [String: Any],
      let publicKeyData = (identity["publicKey"] as? String).flatMap({ Data(base64Encoded: $0) }),
      let signatureData = (identity["signature"] as? String).flatMap({ Data(base64Encoded: $0) }),
      let signedManifest = identity["signedManifest"] as? String,
      let publicKey = try? P256.Signing.PublicKey(derRepresentation: publicKeyData),
      let signature = try? P256.Signing.ECDSASignature(derRepresentation: signatureData)
    else {
      return false
    }

    let message = "\(signedMessagePrefix)\n\(challenge)\n\(signedManifest)"
    guard publicKey.isValidSignature(signature, for: Data(message.utf8)),
      let signedManifestJSON = try? JSONSerialization.jsonObject(with: Data(signedManifest.utf8)) as? [String: Any],
      isManifest(manifest.rawManifestJSON(), equalTo: signedManifestJSON, manifestUrl: manifestUrl)
    else {
      return false
    }

    let publicKeyHash = SHA256.hash(data: publicKeyData)
      .map { String(format: "%02x", $0) }
      .joined()
      .prefix(publicKeyHashLength)
    return manifest.scopeKey() == "\(prefix)\(slug)-\(publicKeyHash)"
  }

  /**
   Compares the manifest that expo-updates returns with the signed manifest. expo-updates adds `isVerified` and
   resolves the asset URLs against the manifest URL, so the signed manifest gets the same URL changes first.
   */
  private static func isManifest(_ received: [String: Any], equalTo signed: [String: Any], manifestUrl: URL) -> Bool {
    var received = received
    received.removeValue(forKey: "isVerified")
    guard var extra = received["extra"] as? [String: Any],
      var expoGo = extra["expoGo"] as? [String: Any]
    else {
      return false
    }
    expoGo.removeValue(forKey: "anonymousIdentity")
    extra["expoGo"] = expoGo
    received["extra"] = extra

    var expected = signed
    guard var launchAsset = expected["launchAsset"] as? [String: Any],
      let launchAssetUrl = (launchAsset["url"] as? String).flatMap({ resolvedAbsoluteUrl($0, manifestUrl: manifestUrl) })
    else {
      return false
    }
    launchAsset["url"] = launchAssetUrl
    expected["launchAsset"] = launchAsset

    if let assets = expected["assets"] as? [[String: Any]] {
      var resolvedAssets: [[String: Any]] = []
      for var asset in assets {
        guard let assetUrl = (asset["url"] as? String).flatMap({ resolvedAbsoluteUrl($0, manifestUrl: manifestUrl) }) else {
          return false
        }
        asset["url"] = assetUrl
        resolvedAssets.append(asset)
      }
      expected["assets"] = resolvedAssets
    }

    return NSDictionary(dictionary: received).isEqual(to: expected)
  }

  /**
   Resolves the URL in the same way as `ExpoUpdatesUpdate`. A relative URL is not valid: it would resolve against
   the address of the server that sent the manifest, and that server can be any server.
   */
  private static func resolvedAbsoluteUrl(_ urlString: String, manifestUrl: URL) -> String? {
    guard URL(string: urlString)?.scheme != nil else {
      return nil
    }
    return URL(string: urlString, relativeTo: manifestUrl)?.absoluteURL.absoluteString ?? urlString
  }
}
