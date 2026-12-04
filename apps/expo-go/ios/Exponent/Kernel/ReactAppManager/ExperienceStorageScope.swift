// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation

@objc(EXExperienceStorageScope)
final class ExperienceStorageScope: NSObject {
  @objc let documentDirectory: String
  @objc let cachesDirectory: String
  @objc let applicationSupportDirectory: String
  @objc let temporaryDirectory: String
  @objc let userDefaults: UserDefaults
  @objc let keychainServicePrefix: String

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
