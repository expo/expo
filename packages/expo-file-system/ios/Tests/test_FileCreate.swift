// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoFileSystem

// `FileManager.createFile` reports failure only through its return value.
// `File.create()` must throw when no file was created, and must not throw when it was.
@Suite("File create")
struct FileCreateTests {
  private let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)

  init() throws {
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
  }

  @Test
  func testThrowsWhenTheParentDirectoryIsMissing() throws {
    defer { try? FileManager.default.removeItem(at: root) }
    let fileUrl = root.appendingPathComponent("missing/file.txt")

    #expect(throws: UnableToCreateException.self) {
      try FileSystemFile(url: fileUrl).create(CreateOptions())
    }
    #expect(!FileManager.default.fileExists(atPath: fileUrl.path))
  }

  @Test
  func testCreatesAFileInAnExistingDirectory() throws {
    defer { try? FileManager.default.removeItem(at: root) }
    let fileUrl = root.appendingPathComponent("file.txt")

    try FileSystemFile(url: fileUrl).create(CreateOptions())
    #expect(FileManager.default.fileExists(atPath: fileUrl.path))
  }

  @Test
  func testCreatesTheMissingParentWithIntermediates() throws {
    defer { try? FileManager.default.removeItem(at: root) }
    let fileUrl = root.appendingPathComponent("missing/file.txt")
    let options = CreateOptions()
    options.intermediates = true

    try FileSystemFile(url: fileUrl).create(options)
    #expect(FileManager.default.fileExists(atPath: fileUrl.path))
  }

  @Test
  func testOverwritesAnExistingFile() throws {
    defer { try? FileManager.default.removeItem(at: root) }
    let fileUrl = root.appendingPathComponent("file.txt")
    try Data("old".utf8).write(to: fileUrl)
    let options = CreateOptions()
    options.overwrite = true

    try FileSystemFile(url: fileUrl).create(options)
    #expect(try Data(contentsOf: fileUrl).isEmpty)
  }
}
