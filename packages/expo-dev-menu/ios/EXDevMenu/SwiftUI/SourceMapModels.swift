// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation

struct SourceMap: Codable, Sendable {
  let version: Int
  let sources: [String]
  let sourcesContent: [String?]?
  let mappings: String
  let names: [String]

  private enum SectionCodingKeys: String, CodingKey {
    case sections
  }

  private struct Section: Decodable {
    let map: SourceMap?
  }

  init(version: Int, sources: [String], sourcesContent: [String?]?, mappings: String, names: [String]) {
    self.version = version
    self.sources = sources
    self.sourcesContent = sourcesContent
    self.mappings = mappings
    self.names = names
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    self.version = try container.decode(Int.self, forKey: .version)

    let sectionContainer = try decoder.container(keyedBy: SectionCodingKeys.self)
    if let sections = try sectionContainer.decodeIfPresent([Section].self, forKey: .sections) {
      var allSources: [String] = []
      var allContents: [String?] = []
      var hasAnyContent = false

      for section in sections {
        guard let map = section.map else {
          continue
        }
        allSources.append(contentsOf: map.sources)
        if let contents = map.sourcesContent {
          hasAnyContent = true
          let clamped = contents.prefix(map.sources.count)
          allContents.append(contentsOf: clamped)
          if clamped.count < map.sources.count {
            allContents.append(contentsOf: repeatElement(nil, count: map.sources.count - clamped.count))
          }
        } else {
          allContents.append(contentsOf: repeatElement(nil, count: map.sources.count))
        }
      }

      self.sources = allSources
      self.sourcesContent = hasAnyContent ? allContents : nil
      self.mappings = ""
      self.names = []
    } else {
      self.sources = try container.decode([String].self, forKey: .sources)
      self.sourcesContent = try container.decodeIfPresent([String?].self, forKey: .sourcesContent)
      self.mappings = try container.decodeIfPresent(String.self, forKey: .mappings) ?? ""
      self.names = try container.decodeIfPresent([String].self, forKey: .names) ?? []
    }
  }
}

struct FileTreeNode: Identifiable, Hashable, Sendable {
  var id: String { path }
  let name: String
  let path: String
  let isDirectory: Bool
  var children: [FileTreeNode]
  let contentIndex: Int?

  let searchableName: String
  let searchablePath: String

  init(name: String, path: String, isDirectory: Bool, children: [FileTreeNode] = [], contentIndex: Int? = nil) {
    self.name = name
    self.path = path
    self.isDirectory = isDirectory
    self.children = children
    self.contentIndex = contentIndex
    self.searchableName = name.lowercased()
    self.searchablePath = path.lowercased()
  }

  func hash(into hasher: inout Hasher) {
    hasher.combine(id)
  }

  static func == (lhs: FileTreeNode, rhs: FileTreeNode) -> Bool {
    lhs.id == rhs.id
  }
}

enum SourceMapLoadingState: Sendable {
  case idle
  case loading
  case loaded(SourceMap)
  case error(SourceMapError)
}

enum SourceMapError: Error, LocalizedError, Sendable {
  case noBundleURL
  case invalidSourceMapURL
  case networkError(Error)
  case parseError(Error)
  case httpError(Int)
  case noSourceMapFound
  case invalidInlineSourceMap

  var errorDescription: String? {
    switch self {
    case .noBundleURL:
      return "No bundle URL available. Make sure the app is connected to Metro."
    case .invalidSourceMapURL:
      return "Could not construct source map URL."
    case .networkError(let error):
      return "Network error: \(error.localizedDescription)"
    case .parseError(let error):
      return "Failed to parse source map: \(error.localizedDescription)"
    case .httpError(let code):
      return "HTTP error: \(code)"
    case .noSourceMapFound:
      return "No source map found. Enable inline source maps in your Metro config or ensure the bundle is stored locally."
    case .invalidInlineSourceMap:
      return "Found inline source map but failed to decode it."
    }
  }
}
