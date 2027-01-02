// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation
import Testing

@testable import ExpoFileSystem

@Suite("Directory size")
struct DirectorySizeTests {
  private let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)

  @Test
  func `sums every nested entry without following symbolic links`() throws {
    let nested = root.appendingPathComponent("nested/日本 %20", isDirectory: true)
    let outside = root.appendingPathExtension("outside")
    defer {
      try? FileManager.default.removeItem(at: root)
      try? FileManager.default.removeItem(at: outside)
    }
    try FileManager.default.createDirectory(at: nested, withIntermediateDirectories: true)
    try Data(count: 5000).write(to: outside)
    try Data(count: 100).write(to: root.appendingPathComponent("a"))
    try Data(count: 23).write(to: nested.appendingPathComponent(".hidden"))
    try FileManager.default.createSymbolicLink(at: nested.appendingPathComponent("link"), withDestinationURL: outside)

    let expected = try FileManager.default.subpathsOfDirectory(atPath: root.path).reduce(Int64(0)) { size, subpath in
      let attributes = try FileManager.default.attributesOfItem(atPath: root.appendingPathComponent(subpath).path)
      return size + (try #require(attributes[.size] as? Int64))
    }

    #expect(try FileSystemDirectory(url: root).size == expected)
  }

  @Test
  func `throws for a directory that does not exist`() {
    #expect(throws: UnableToGetSizeException.self) {
      _ = try FileSystemDirectory(url: root).size
    }
  }
}
