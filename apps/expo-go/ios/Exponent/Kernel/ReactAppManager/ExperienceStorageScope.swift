// Copyright 2015-present 650 Industries. All rights reserved.

import CryptoKit
import Foundation

@objc(EXExperienceStorageScope)
final class ExperienceStorageScope: NSObject {
  @objc let documentDirectory: String
  @objc let cachesDirectory: String
  @objc let applicationSupportDirectory: String
  @objc let temporaryDirectory: String
  @objc let userDefaults: UserDefaults
  @objc let keychainServicePrefix: String
  @objc let webViewDataStoreIdentifier: UUID

  @objc
  init(scopeKey: String) {
    let hash = (scopeKey as NSString).hexEncodedSHA256()
    let directoryName = Self.isValidScopeKey(scopeKey) ? scopeKey : "invalid-\(hash)"
    documentDirectory = Self.directory(.documentDirectory, directoryName)
    cachesDirectory = Self.directory(.cachesDirectory, directoryName)
    applicationSupportDirectory = Self.directory(.applicationSupportDirectory, directoryName)
    temporaryDirectory = Self.directory(FileManager.default.temporaryDirectory.path, directoryName)
    userDefaults = UserDefaults(suiteName: "host.exp.Exponent.ExperienceData.\(hash)")!
    keychainServicePrefix = Data(scopeKey.utf8).base64EncodedString() + ":"
    webViewDataStoreIdentifier = Self.webViewDataStoreIdentifier(forScopeKey: scopeKey)
  }

  /// Derives a deterministic, non-zero RFC 4122 UUID for `WKWebsiteDataStore.dataStore(forIdentifier:)` from `scopeKey`.
  @objc
  static func webViewDataStoreIdentifier(forScopeKey scopeKey: String) -> UUID {
    let input = Data(("host.exp.Exponent.WebViewDataStore:" + scopeKey).utf8)
    let digest = Array(SHA256.hash(data: input))
    var bytes = Array(digest.prefix(16))
    bytes[6] = (bytes[6] & 0x0F) | 0x50
    bytes[8] = (bytes[8] & 0x3F) | 0x80
    let uuid: uuid_t = (
      bytes[0], bytes[1], bytes[2], bytes[3],
      bytes[4], bytes[5], bytes[6], bytes[7],
      bytes[8], bytes[9], bytes[10], bytes[11],
      bytes[12], bytes[13], bytes[14], bytes[15]
    )
    return UUID(uuid: uuid)
  }

  // The scope key becomes a directory path, so it may not contain control characters, and no segment may be empty, `.` or `..`.
  @objc
  static func isValidScopeKey(_ scopeKey: String) -> Bool {
    if scopeKey.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains) {
      return false
    }
    let segments = scopeKey.split(separator: "/", omittingEmptySubsequences: false)
    return !segments.contains { $0.isEmpty || $0 == "." || $0 == ".." }
  }

  private static func directory(_ base: FileManager.SearchPathDirectory, _ directoryName: String) -> String {
    return directory(NSSearchPathForDirectoriesInDomains(base, .userDomainMask, true)[0], directoryName)
  }

  private static func directory(_ root: String, _ directoryName: String) -> String {
    return (root as NSString).appendingPathComponent("ExponentExperienceData").appending("/\(directoryName)")
  }
}
