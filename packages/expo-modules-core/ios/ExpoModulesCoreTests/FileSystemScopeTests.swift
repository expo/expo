// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoModulesCore

@Suite("FileSystem scope")
final class FileSystemScopeTests {
  let root: URL
  let container: URL
  let bundle: URL
  let temporary: URL
  let ownDocuments: URL
  let ownCaches: URL
  let ownTemporary: URL
  let peerDocuments: URL

  init() throws {
    root = FileManager.default.temporaryDirectory.appendingPathComponent("FileSystemScopeTests-\(UUID().uuidString)", isDirectory: true)
    container = root.appendingPathComponent("container", isDirectory: true)
    bundle = root.appendingPathComponent("bundle/App.app", isDirectory: true)
    temporary = container.appendingPathComponent("tmp", isDirectory: true)
    ownDocuments = container.appendingPathComponent("Documents/ExponentExperienceData/@owner/own", isDirectory: true)
    ownCaches = container.appendingPathComponent("Library/Caches/ExponentExperienceData/@owner/own", isDirectory: true)
    ownTemporary = temporary.appendingPathComponent("ExponentExperienceData/@owner/own", isDirectory: true)
    peerDocuments = container.appendingPathComponent("Documents/ExponentExperienceData/@owner/peer", isDirectory: true)
    for directory in [bundle, ownTemporary, ownDocuments, ownCaches, peerDocuments, container.appendingPathComponent("Library/Preferences")] {
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }
  }

  deinit {
    try? FileManager.default.removeItem(at: root)
  }

  func access(_ url: URL, scoped: Bool = true) -> FileSystemUtilities.LocalPathAccess {
    return FileSystemUtilities.localPathAccess(
      url,
      internalDirectories: [ownDocuments, ownCaches, ownTemporary],
      scoped: scoped,
      bundleDirectory: bundle,
      temporaryDirectory: temporary,
      containerDirectory: container
    )
  }

  @Test
  func `own directories are readable and writable`() {
    #expect(access(ownDocuments.appendingPathComponent("file.txt")) == .readWrite)
    #expect(access(ownCaches.appendingPathComponent("nested/file.txt")) == .readWrite)
    #expect(access(ownDocuments) == .readWrite)
  }

  @Test
  func `another project's directory is denied`() {
    #expect(access(peerDocuments.appendingPathComponent("file.txt")) == .denied)
  }

  @Test
  func `the rest of the container is denied`() {
    #expect(access(container.appendingPathComponent("Library/Preferences/app.plist")) == .denied)
    #expect(access(container.appendingPathComponent("Library/Application Support/.expo-internal")) == .denied)
    #expect(access(container.appendingPathComponent("Documents")) == .denied)
    #expect(access(container) == .denied)
  }

  @Test
  func `a read-only file is readable and its neighbors are denied`() {
    let assets = container.appendingPathComponent("Library/Application Support/.expo-internal")
    let config = AppContextConfig(
      scopedDocumentDirectory: ownDocuments,
      cacheDirectory: ownCaches,
      applicationSupportDirectory: ownCaches,
      temporaryDirectory: ownTemporary,
      userDefaults: .standard,
      keychainServicePrefix: "",
      readOnlyFiles: [assets.appendingPathComponent("own.db")]
    )
    func access(_ name: String) -> FileSystemUtilities.LocalPathAccess {
      return FileSystemUtilities.localPathAccess(
        assets.appendingPathComponent(name),
        internalDirectories: [ownDocuments, ownCaches, ownTemporary],
        readOnlyFiles: config.readOnlyFiles,
        scoped: true,
        bundleDirectory: bundle,
        temporaryDirectory: temporary,
        containerDirectory: container
      )
    }
    #expect(access("own.db") == .read)
    #expect(access("../.expo-internal/own.db") == .read)
    #expect(access("peer.db") == .denied)
    #expect(access("own.db/child") == .denied)
  }

  @Test
  func `parent references cannot leave the own directory`() {
    let escaped = URL(fileURLWithPath: ownDocuments.path + "/../peer/file.txt")
    #expect(access(escaped) == .denied)
  }

  @Test
  func `parent references cannot leave the bundle`() {
    let escaped = URL(fileURLWithPath: bundle.path + "/../../container/Library/Preferences/app.plist")
    #expect(access(escaped) == .denied)
    #expect(access(bundle.appendingPathComponent("asset.png")) == .read)
  }

  @Test
  func `a symbolic link in the own directory cannot reach the container`() throws {
    let link = ownDocuments.appendingPathComponent("link")
    try FileManager.default.createSymbolicLink(at: link, withDestinationURL: container.appendingPathComponent("Library/Preferences"))
    #expect(access(link.appendingPathComponent("app.plist")) == .denied)
    #expect(access(link.appendingPathComponent("new/file.plist")) == .denied)
  }

  @Test
  func `a parent reference after a symbolic link leaves the link's target`() throws {
    let target = container.appendingPathComponent("Library/Preferences/sub")
    try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
    let link = ownDocuments.appendingPathComponent("link")
    try FileManager.default.createSymbolicLink(at: link, withDestinationURL: target)
    #expect(access(URL(fileURLWithPath: link.path + "/../app.plist")) == .denied)
  }

  @Test
  func `a dangling symbolic link in the own directory cannot reach the container`() throws {
    let link = ownDocuments.appendingPathComponent("dangling")
    try FileManager.default.createSymbolicLink(atPath: link.path, withDestinationPath: "../../../../Library/Preferences/new.plist")
    #expect(access(link) == .denied)
  }

  @Test
  func `a chain of symbolic links longer than the kernel limit is denied`() throws {
    var target = peerDocuments
    for index in 0..<70 {
      let link = ownDocuments.appendingPathComponent("link\(index)")
      try FileManager.default.createSymbolicLink(at: link, withDestinationURL: target)
      target = link
    }
    #expect(access(target.appendingPathComponent("file.txt")) == .denied)
  }

  @Test
  func `a missing path in the own directory stays readable and writable`() {
    #expect(access(ownDocuments.appendingPathComponent("missing/nested/file.txt")) == .readWrite)
  }

  @Test
  func `only the own part of the temporary directory is readable and writable`() {
    #expect(access(ownTemporary.appendingPathComponent("file.txt")) == .readWrite)
    #expect(access(temporary.appendingPathComponent("file.txt")) == .denied)
    #expect(access(temporary.appendingPathComponent("ExponentExperienceData/@owner/peer/file.txt")) == .denied)
    #expect(access(temporary) == .denied)
  }

  @Test
  func `React Native temporary files are readable but their directory is denied`() {
    let directory = temporary.appendingPathComponent("ReactNative", isDirectory: true)
    #expect(access(directory.appendingPathComponent("capture.png")) == .read)
    #expect(access(directory) == .denied)
    #expect(access(directory.appendingPathComponent("nested/capture.png")) == .denied)
  }

  @Test
  func `paths outside the container are left to the system`() {
    #expect(access(root.appendingPathComponent("elsewhere/file.txt")) == .system)
  }

  @Test(arguments: ["/.nofollow", "/.resolve/1", "/.resolve/1/..", "/./.nofollow", "/.unknown"])
  func `system path prefixes are denied`(prefix: String) throws {
    let file = peerDocuments.appendingPathComponent("file.txt")
    try Data().write(to: file)
    let path = try #require(file.resourceValues(forKeys: [.canonicalPathKey]).canonicalPath)
    #expect(access(URL(fileURLWithPath: prefix + path)) == .denied)

    let link = ownDocuments.appendingPathComponent("link")
    try FileManager.default.createSymbolicLink(atPath: link.path, withDestinationPath: prefix + path)
    #expect(access(link) == .denied)
  }

  @Test
  func `device files are denied`() {
    #expect(access(URL(fileURLWithPath: "/dev/fd/0")) == .denied)
    #expect(access(URL(fileURLWithPath: "/dev/../dev/fd/0")) == .denied)
  }

  @Test
  func `an unscoped context keeps system access to the container`() {
    #expect(access(container.appendingPathComponent("Library/Preferences/app.plist"), scoped: false) == .system)
    #expect(access(peerDocuments.appendingPathComponent("file.txt"), scoped: false) == .system)
  }

  @Test
  func `a manager created from a scoped config denies the rest of the container`() {
    let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true)
    let config = AppContextConfig(
      scopedDocumentDirectory: home.appendingPathComponent("Documents/ExponentExperienceData/scope-tests-own"),
      cacheDirectory: home.appendingPathComponent("Library/Caches/ExponentExperienceData/scope-tests-own"),
      applicationSupportDirectory: home.appendingPathComponent("Library/Application Support/ExponentExperienceData/scope-tests-own"),
      temporaryDirectory: home.appendingPathComponent("tmp/ExponentExperienceData/scope-tests-own"),
      userDefaults: .standard,
      keychainServicePrefix: ""
    )
    let manager = FileSystemManager(config: config)
    defer {
      for directory in [config.documentDirectory, config.cacheDirectory, config.applicationSupportDirectory].compactMap({ $0 }) {
        try? FileManager.default.removeItem(at: directory)
      }
    }
    #expect(manager.getPathPermissions(home.appendingPathComponent("Documents/ExponentExperienceData/scope-tests-own/file.txt").path) == [.read, .write])
    #expect(manager.getPathPermissions(home.appendingPathComponent("Documents/ExponentExperienceData/scope-tests-peer/file.txt").path) == [])
    #expect(manager.getPathPermissions(home.appendingPathComponent("Library/Preferences").path) == [])
  }

  @Test
  func `a scoped app context denies the shared temporary directory`() throws {
    let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true)
    let config = AppContextConfig(
      scopedDocumentDirectory: home.appendingPathComponent("Documents/ExponentExperienceData/scope-tests-own"),
      cacheDirectory: home.appendingPathComponent("Library/Caches/ExponentExperienceData/scope-tests-own"),
      applicationSupportDirectory: home.appendingPathComponent("Library/Application Support/ExponentExperienceData/scope-tests-own"),
      temporaryDirectory: home.appendingPathComponent("tmp/ExponentExperienceData/scope-tests-own"),
      userDefaults: .standard,
      keychainServicePrefix: ""
    )
    let shared = FileManager.default.temporaryDirectory.appendingPathComponent("scope-tests-\(UUID().uuidString).txt")
    try Data().write(to: shared)
    let manager = FileSystemManager(config: config)
    defer {
      try? FileManager.default.removeItem(at: shared)
      for directory in [config.documentDirectory, config.cacheDirectory, config.applicationSupportDirectory, config.temporaryDirectory].compactMap({ $0 }) {
        try? FileManager.default.removeItem(at: directory)
      }
    }
    #expect(manager.getPathPermissions(shared.path) == [])
    #expect(FileSystemUtilities.permissions(AppContext(config: config), for: shared) == [])
  }

  @Test
  func `external permissions give React Native temporary files only read access`() throws {
    let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true)
    let config = AppContextConfig(
      scopedDocumentDirectory: home.appendingPathComponent("Documents/ExponentExperienceData/scope-tests-own"),
      cacheDirectory: home.appendingPathComponent("Library/Caches/ExponentExperienceData/scope-tests-own"),
      applicationSupportDirectory: home.appendingPathComponent("Library/Application Support/ExponentExperienceData/scope-tests-own"),
      temporaryDirectory: home.appendingPathComponent("tmp/ExponentExperienceData/scope-tests-own"),
      userDefaults: .standard,
      keychainServicePrefix: ""
    )
    let reactNativeFile = FileManager.default.temporaryDirectory.appendingPathComponent("ReactNative/scope-tests-\(UUID().uuidString).png")
    try FileManager.default.createDirectory(at: reactNativeFile.deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data().write(to: reactNativeFile)
    let manager = FileSystemManager(config: config)
    defer {
      try? FileManager.default.removeItem(at: reactNativeFile)
      for directory in [config.documentDirectory, config.cacheDirectory, config.applicationSupportDirectory, config.temporaryDirectory].compactMap({ $0 }) {
        try? FileManager.default.removeItem(at: directory)
      }
    }
    #expect(manager.getExternalPathPermissions(reactNativeFile) == .read)
  }

  @Test
  func `a config with a custom document directory is not scoped`() {
    let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true)
    let config = AppContextConfig(
      documentDirectory: home.appendingPathComponent("Documents/scope-tests-custom"),
      cacheDirectory: nil,
      appGroups: nil
    )
    #expect(config.scoped == false)
    #expect(FileSystemManager(config: config).getPathPermissions(home.appendingPathComponent("Library/Preferences").path) != [])
  }

  @Test
  func `the keychain service is prefixed only in a scoped config`() {
    let scoped = AppContextConfig(
      scopedDocumentDirectory: ownDocuments,
      cacheDirectory: ownCaches,
      applicationSupportDirectory: ownCaches,
      temporaryDirectory: temporary,
      userDefaults: .standard,
      keychainServicePrefix: "c2NvcGU=:"
    )
    let unscoped = AppContextConfig(documentDirectory: nil, cacheDirectory: nil, appGroups: nil)
    #expect(scoped.keychainService("app") == "c2NvcGU=:app")
    #expect(unscoped.keychainService("app") == "app")
  }
}
