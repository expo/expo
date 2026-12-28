// Copyright 2015-present 650 Industries. All rights reserved.

import EXUpdates
import Foundation

@objc(EXStoredSessionCleanup)
@objcMembers
final class StoredSessionCleanup: NSObject {
  private static let completedKey = "ExpoGoStoredSessionsRemoved"

  static func run(on database: UpdatesDatabase, defaults: UserDefaults) {
    do {
      let condition = "\"headers\" LIKE '%Expo-Session%'"
      let hasStoredSessions = try !database.execute(sql: "SELECT 1 FROM \"updates\" WHERE \(condition) LIMIT 1;", withArgs: nil).isEmpty
      if !hasStoredSessions && defaults.bool(forKey: completedKey) {
        return
      }
      defaults.set(false, forKey: completedKey)
      _ = try database.execute(sql: "UPDATE \"updates\" SET \"headers\" = NULL WHERE \(condition);", withArgs: nil)
      _ = try database.execute(sql: "VACUUM;", withArgs: nil)
      try removeUnusedDatabaseFiles(of: database)
      URLCache.shared.removeAllCachedResponses()
      defaults.set(true, forKey: completedKey)
    } catch {
      print("Failed to remove stored sessions: \(error)")
    }
  }

  private static func removeUnusedDatabaseFiles(of database: UpdatesDatabase) throws {
    guard let path = try database.execute(sql: "PRAGMA database_list;", withArgs: nil).first?["file"] as? String else {
      return
    }
    let current = URL(fileURLWithPath: path)
    let directory = current.deletingLastPathComponent()
    for name in try FileManager.default.contentsOfDirectory(atPath: directory.path)
    where !name.hasPrefix(current.lastPathComponent) && name.range(of: #"^(\d+\.\d+-)?expo-v\d+\.db"#, options: .regularExpression) != nil {
      try FileManager.default.removeItem(at: directory.appendingPathComponent(name))
    }
  }
}
