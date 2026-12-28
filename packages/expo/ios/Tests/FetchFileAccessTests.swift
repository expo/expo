// Copyright 2015-present 650 Industries. All rights reserved.

import ExpoModulesCore
import Foundation
import Testing

@testable import Expo

@Suite("Fetch file access")
struct FetchFileAccessTests {
  private let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)

  @Test
  func `a scoped project reads its own files`() throws {
    try ensureReadable(root.appendingPathComponent("own/documents/a.txt"), appContext: scopedAppContext())
  }

  @Test(arguments: ["file", "FILE"])
  func `a scoped project fails to read a file outside its directories`(scheme: String) throws {
    let paths = ["other/documents/a.txt", "own/documents/../../other/documents/a.txt"]
    for path in paths {
      let url = try #require(URL(string: "\(scheme)://\(root.path)/\(path)"))
      #expect(throws: FetchFilePermissionException.self) {
        try ensureReadable(url, appContext: scopedAppContext())
      }
    }
  }

  @Test
  func `an unscoped app reads files outside its directories`() throws {
    try ensureReadable(root.appendingPathComponent("other/a.txt"), appContext: AppContext())
  }

  @Test
  func `remote URLs are not checked`() throws {
    try ensureReadable(#require(URL(string: "https://example.test/")), appContext: scopedAppContext())
  }

  private func scopedAppContext() -> AppContext {
    let own = root.appendingPathComponent("own", isDirectory: true)
    let directory = { (name: String) in own.appendingPathComponent(name, isDirectory: true) }
    let config = AppContextConfig(
      scopedDocumentDirectory: directory("documents"),
      cacheDirectory: directory("caches"),
      applicationSupportDirectory: directory("support"),
      temporaryDirectory: directory("tmp"),
      userDefaults: .standard,
      keychainServicePrefix: "test"
    )
    return AppContext(config: config)
  }
}
