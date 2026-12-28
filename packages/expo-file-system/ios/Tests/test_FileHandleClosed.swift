// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoFileSystem

// Reading from a closed `FileHandle` used to fail with Foundation's "file doesn't exist" text.
// The file is still there, so the error must say that the handle is closed instead.
@Suite("File handle after close")
struct FileHandleClosedTests {
  private let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)

  init() throws {
    try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
  }

  @Test
  func testReadAfterCloseSaysTheHandleIsClosed() throws {
    defer { try? FileManager.default.removeItem(at: root) }
    let fileUrl = root.appendingPathComponent("file.txt")
    try Data("abcde".utf8).write(to: fileUrl)
    let handle = try FileSystemFileHandle(file: FileSystemFile(url: fileUrl), mode: .read)
    try handle.close()

    let error = #expect(throws: UnableToReadHandleException.self) {
      try handle.read(1)
    }
    #expect(error?.code == "ERR_UNABLE_TO_READ_HANDLE")
    #expect(error?.reason == "Unable to read from a file handle: file handle is closed")
  }
}
