// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoFileSystem

// Downloads and renames join a name onto a directory after the permission check on that directory.
// The name can come from a URL or a response, so it must not move the result to another directory.
@Suite("Direct child URL")
struct DirectChildUrlTests {
  private let directory = URL(fileURLWithPath: "/data/Documents/downloads", isDirectory: true)

  @Test(arguments: ["", ".", "..", "../x", "../../Library/Preferences/x.plist", "a/b", "/etc/x"])
  func testRejectsNamesThatAreNotASinglePathSegment(name: String) {
    #expect(directChildUrl(of: directory, name: name) == nil)
  }

  @Test(arguments: ["report.pdf", "report final.pdf", ".hidden", "a..b"])
  func testKeepsOrdinaryNamesInsideTheDirectory(name: String) throws {
    let url = try #require(directChildUrl(of: directory, name: name))
    #expect(url.lastPathComponent == name)
    #expect(url.deletingLastPathComponent().standardizedFileURL.path == directory.standardizedFileURL.path)
  }

  // `lastPathComponent` decodes "%2f", so this is the name a download would get from such a URL.
  @Test
  func testRejectsTheLastPathComponentOfAUrlWithEncodedSeparators() throws {
    let url = try #require(URL(string: "https://example.invalid/..%2f..%2fLibrary%2fx.plist"))
    #expect(url.lastPathComponent.contains("/"))
    #expect(directChildUrl(of: directory, name: url.lastPathComponent) == nil)
  }

  @Test
  func testRenameRefusesANameOutsideTheParentDirectory() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let inner = root.appendingPathComponent("inner")
    try FileManager.default.createDirectory(at: inner, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: root) }
    let fileUrl = inner.appendingPathComponent("a.txt")
    try Data("a".utf8).write(to: fileUrl)

    let file = FileSystemFile(url: fileUrl)
    #expect(throws: UnableToCreateException.self) {
      try file.rename("../moved.txt")
    }
    #expect(FileManager.default.fileExists(atPath: fileUrl.path))
    #expect(!FileManager.default.fileExists(atPath: root.appendingPathComponent("moved.txt").path))
  }

  // A source that ends in ".." gives the name "..", so the target would be the parent of the destination.
  // With `overwrite` that parent is deleted before the copy.
  @Test
  func testCopyRefusesASourceNameThatLeavesTheDestinationDirectory() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let source = root.appendingPathComponent("source/child")
    let destination = root.appendingPathComponent("destination/inner")
    try FileManager.default.createDirectory(at: source, withIntermediateDirectories: true)
    try FileManager.default.createDirectory(at: destination, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: root) }
    let siblingUrl = root.appendingPathComponent("destination/sibling.txt")
    try Data("keep".utf8).write(to: siblingUrl)

    let sourceDirectory = FileSystemDirectory(url: source.appendingPathComponent(".."))
    let options = RelocationOptions()
    options.overwrite = true
    #expect(throws: UnableToCreateException.self) {
      try sourceDirectory.copy(to: FileSystemDirectory(url: destination), options: options)
    }
    #expect(FileManager.default.fileExists(atPath: siblingUrl.path))
  }
}
