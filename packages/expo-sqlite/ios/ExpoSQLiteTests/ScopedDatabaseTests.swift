// Copyright 2015-present 650 Industries. All rights reserved.

import Testing

@testable import ExpoModulesCore
@testable import ExpoSQLite

/// Exercises the limits on database paths and extensions in a scoped app context, which only Expo Go uses.
@Suite("Scoped databases")
@JavaScriptActor
final class ScopedDatabaseTests {
  private let root: URL
  private let own: URL
  private let other: URL
  private let appContext: AppContext
  private let module: SQLiteModule

  init() throws {
    root = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true)
      .appendingPathComponent("Documents/ScopedDatabaseTests-\(UUID().uuidString)")
    own = root.appendingPathComponent("own")
    other = root.appendingPathComponent("other")
    for directory in [own, other] {
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }
    let config = AppContextConfig(
      scopedDocumentDirectory: own,
      cacheDirectory: own.appendingPathComponent("cache"),
      applicationSupportDirectory: own.appendingPathComponent("support"),
      temporaryDirectory: own.appendingPathComponent("tmp"),
      userDefaults: .standard,
      keychainServicePrefix: "",
      readOnlyFiles: [other.appendingPathComponent("asset.db")]
    )
    appContext = AppContext(config: config)
    module = SQLiteModule(appContext: appContext)
  }

  deinit {
    try? FileManager.default.removeItem(at: root)
  }

  private func createDatabase(at url: URL) {
    var pointer: OpaquePointer?
    exsqlite3_open(url.path, &pointer)
    exsqlite3_exec(pointer, "CREATE TABLE test (id INTEGER)", nil, nil, nil)
    exsqlite3_close(pointer)
  }

  private func withRestrictedDatabase(_ body: (NativeDatabase) throws -> Void) rethrows {
    var pointer: OpaquePointer?
    #expect(exsqlite3_open(":memory:", &pointer) == SQLITE_OK)
    let database = NativeDatabase(pointer, databasePath: ":memory:", openOptions: OpenDatabaseOptions())
    module.restrictToProjectDirectories(database)
    defer { exsqlite3_close(pointer) }
    try body(database)
  }

  @Test
  func `allows a new database in the project directories`() throws {
    try module.ensureDatabasePathExistsSync(databasePath: own.appendingPathComponent("nested/a.db").path)
    #expect(FileManager.default.fileExists(atPath: own.appendingPathComponent("nested").path))
  }

  @Test
  func `denies a path outside the project directories and creates nothing`() {
    for path in [other.appendingPathComponent("nested/a.db").path, own.path + "/../other/nested/a.db"] {
      #expect(throws: DatabaseAccessDeniedException.self) {
        try module.ensureDatabasePathExistsSync(databasePath: path)
      }
      #expect(throws: DatabaseAccessDeniedException.self) {
        try module.ensureDatabasePathExistsSync(databasePath: "file://" + path)
      }
    }
    #expect(!FileManager.default.fileExists(atPath: other.appendingPathComponent("nested").path))
  }

  @Test
  func `does not delete a database outside the project directories`() {
    let database = other.appendingPathComponent("a.db")
    createDatabase(at: database)
    #expect(throws: DatabaseAccessDeniedException.self) {
      try module.deleteDatabaseSync(databasePath: database.path)
    }
    #expect(FileManager.default.fileExists(atPath: database.path))
  }

  @Test
  func `does not import from or to a path outside the project directories`() async {
    let ownFile = own.appendingPathComponent("a.db")
    let otherFile = other.appendingPathComponent("a.db")
    createDatabase(at: ownFile)
    createDatabase(at: otherFile)
    let copy = own.appendingPathComponent("copy.db")

    for source in [otherFile.absoluteString, otherFile.path, "https://example.com" + otherFile.path] {
      await #expect(throws: DatabaseAccessDeniedException.self) {
        try await module.importAssetDatabaseAsync(
          databasePath: copy.path,
          assetDatabasePath: source,
          forceOverwrite: true
        )
      }
    }
    await #expect(throws: DatabaseAccessDeniedException.self) {
      try await module.importAssetDatabaseAsync(
        databasePath: otherFile.path,
        assetDatabasePath: ownFile.absoluteString,
        forceOverwrite: true
      )
    }
    #expect(!FileManager.default.fileExists(atPath: copy.path))
  }

  @Test
  func `imports a read-only file but does not open it`() async throws {
    let asset = other.appendingPathComponent("asset.db")
    createDatabase(at: asset)
    let copy = own.appendingPathComponent("copy.db")

    try await module.importAssetDatabaseAsync(
      databasePath: copy.path,
      assetDatabasePath: asset.absoluteString,
      forceOverwrite: true
    )
    #expect(FileManager.default.fileExists(atPath: copy.path))
    #expect(throws: DatabaseAccessDeniedException.self) {
      try module.ensureDatabasePathExistsSync(databasePath: asset.path)
    }
  }

  @Test
  func `attaches only databases in the project directories`() throws {
    let ownFile = own.appendingPathComponent("a.db")
    let otherFile = other.appendingPathComponent("a.db")
    createDatabase(at: ownFile)
    createDatabase(at: otherFile)

    try withRestrictedDatabase { database in
      try database.execSync(source: "ATTACH '\(ownFile.path)' AS own; SELECT * FROM own.test; DETACH own")
      try database.execSync(source: "ATTACH ':memory:' AS memory; ATTACH '' AS temporary")
      for sql in ["ATTACH '\(otherFile.path)' AS other", "ATTACH '\(other.path)' || '/a.db' AS other"] {
        #expect(throws: SQLiteErrorException.self) {
          try database.execSync(source: sql)
        }
      }
    }
  }

  @Test
  func `vacuums only into the project directories`() throws {
    let ownFile = own.appendingPathComponent("vacuumed.db")
    let otherFile = other.appendingPathComponent("vacuumed.db")

    try withRestrictedDatabase { database in
      try database.execSync(source: "CREATE TABLE test (id INTEGER); VACUUM; VACUUM INTO '\(ownFile.path)'")
      for sql in ["VACUUM INTO '\(otherFile.path)'", "VACUUM INTO '\(other.path)' || '/vacuumed.db'"] {
        #expect(throws: SQLiteErrorException.self) {
          try database.execSync(source: sql)
        }
      }
    }
    #expect(FileManager.default.fileExists(atPath: ownFile.path))
    #expect(!FileManager.default.fileExists(atPath: otherFile.path))
  }

  @Test
  func `loads only bundled extensions`() throws {
    try withRestrictedDatabase { database in
      #expect(throws: ExtensionNotAllowedException.self) {
        try database.loadExtensionSync(libPath: own.appendingPathComponent("a.dylib").path, entryPoint: nil)
      }
      #expect(throws: SQLiteErrorException.self) {
        try database.execSync(source: "SELECT load_extension('\(own.path)/a.dylib')")
      }
      if let vecExtension = module.bundledExtensions["sqlite-vec"], let libPath = vecExtension["libPath"] ?? nil {
        try database.loadExtensionSync(libPath: libPath, entryPoint: vecExtension["entryPoint"] ?? nil)
      }
    }
  }
}
