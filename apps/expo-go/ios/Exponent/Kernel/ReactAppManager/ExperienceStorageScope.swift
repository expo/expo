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
    temporaryDirectory = FileManager.default.temporaryDirectory.appendingPathComponent("ExponentExperienceData/\(directoryName)").path
    userDefaults = UserDefaults(suiteName: "host.exp.Exponent.ExperienceData.\(hash)")!
    keychainServicePrefix = Data(scopeKey.utf8).base64EncodedString() + ":"
  }

  // The scope key becomes a directory path, so no segment may be empty, `.` or `..`.
  @objc
  static func isValidScopeKey(_ scopeKey: String) -> Bool {
    let segments = scopeKey.split(separator: "/", omittingEmptySubsequences: false)
    return !segments.contains { $0.isEmpty || $0 == "." || $0 == ".." }
  }

  private static func directory(_ base: FileManager.SearchPathDirectory, _ directoryName: String) -> String {
    let root = NSSearchPathForDirectoriesInDomains(base, .userDomainMask, true)[0] as NSString
    return root.appendingPathComponent("ExponentExperienceData").appending("/\(directoryName)")
  }
}
