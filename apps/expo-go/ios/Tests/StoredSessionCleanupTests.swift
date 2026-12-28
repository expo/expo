// Copyright 2015-present 650 Industries. All rights reserved.

import EXUpdates
import XCTest
@testable import Expo_Go

final class StoredSessionCleanupTests: XCTestCase {
  private let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  private let suiteName = UUID().uuidString
  private lazy var defaults = UserDefaults(suiteName: suiteName)!

  override func setUpWithError() throws {
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
  }

  override func tearDownWithError() throws {
    defaults.removePersistentDomain(forName: suiteName)
    try FileManager.default.removeItem(at: directory)
  }

  func testRemovesTheSessionFromTheDatabaseFile() throws {
    let database = UpdatesDatabase()
    let headers = try database.databaseQueue.sync {
      try database.openDatabase(inDirectory: directory, logger: UpdatesLogger())
      try insert("{\"Expo-Session\":\"stored-secret\"}", id: "first", into: database)
      try insert("{\"expo-channel-name\":\"main\"}", id: "second", into: database)
      StoredSessionCleanup.run(on: database, defaults: defaults)
      return try database.execute(sql: "SELECT headers FROM updates ORDER BY scope_key;", withArgs: nil).map { $0["headers"] as? String }
    }
    database.closeDatabase()

    XCTAssertEqual(headers, [nil, "{\"expo-channel-name\":\"main\"}"])
    try assertNoSecretInDatabaseFiles()
  }

  func testRunsAgainAfterAFailedVacuum() throws {
    try withDatabase { database in
      StoredSessionCleanup.run(on: database, defaults: defaults)
      try insert("{\"Expo-Session\":\"stored-secret\"}", id: "first", into: database)
      _ = try database.execute(sql: "BEGIN;", withArgs: nil)
      StoredSessionCleanup.run(on: database, defaults: defaults)
      _ = try database.execute(sql: "COMMIT;", withArgs: nil)
      StoredSessionCleanup.run(on: database, defaults: defaults)
    }
    try assertNoSecretInDatabaseFiles()
  }

  func testRemovesTheSessionOfDeletedUpdates() throws {
    try withDatabase { database in
      try insert("{\"Expo-Session\":\"stored-secret\"}", id: "first", into: database)
      _ = try database.execute(sql: "DELETE FROM updates;", withArgs: nil)
      StoredSessionCleanup.run(on: database, defaults: defaults)
    }
    try assertNoSecretInDatabaseFiles()
  }

  func testRemovesUnusedDatabaseFiles() throws {
    for name in ["expo-v9.db", "expo-v9.db-journal", "1700000000.000000-expo-v11.db"] {
      try Data("stored-secret".utf8).write(to: directory.appendingPathComponent(name))
    }
    try Data().write(to: directory.appendingPathComponent("asset.db"))

    try withDatabase { StoredSessionCleanup.run(on: $0, defaults: defaults) }

    XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: directory.path).sorted(), ["asset.db", "expo-v11.db"])
  }

  func testClearsTheURLCacheWithoutStoredUpdates() throws {
    var request = URLRequest(url: URL(string: "https://example.com/manifest")!)
    request.setValue("cached-secret", forHTTPHeaderField: "Expo-Session")
    let response = try XCTUnwrap(HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil))
    URLCache.shared.storeCachedResponse(CachedURLResponse(response: response, data: Data("{}".utf8)), for: request)
    wait(for: [urlCacheFiles(containSecret: true)], timeout: 10)

    try withDatabase { StoredSessionCleanup.run(on: $0, defaults: defaults) }

    wait(for: [urlCacheFiles(containSecret: false)], timeout: 10)
  }

  private func urlCacheFiles(containSecret expected: Bool) -> XCTestExpectation {
    let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    return XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
      let files = FileManager.default.enumerator(at: caches, includingPropertiesForKeys: nil)?.compactMap { $0 as? URL } ?? []
      let containsSecret = files.contains { file in
        file.lastPathComponent.hasPrefix("Cache.db") && (try? Data(contentsOf: file).range(of: Data("cached-secret".utf8))) != nil
      }
      return containsSecret == expected
    }, object: nil)
  }

  private func withDatabase(_ block: (UpdatesDatabase) throws -> Void) throws {
    let database = UpdatesDatabase()
    defer { database.closeDatabase() }
    try database.databaseQueue.sync {
      try database.openDatabase(inDirectory: directory, logger: UpdatesLogger())
      try block(database)
    }
  }

  private func assertNoSecretInDatabaseFiles() throws {
    for file in try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) {
      XCTAssertNil(try Data(contentsOf: file).range(of: Data("stored-secret".utf8)), file.lastPathComponent)
    }
  }

  private func insert(_ headers: String, id: String, into database: UpdatesDatabase) throws {
    _ = try database.execute(
      sql: """
        INSERT INTO "updates" ("id", "scope_key", "commit_time", "runtime_version", "manifest", "status", "keep", "last_accessed", "headers")
        VALUES (?1, ?1, 0, '1', ?3, 0, 0, 0, ?2);
      """,
      withArgs: [id, headers, String(repeating: "x", count: 10_000)]
    )
  }
}
