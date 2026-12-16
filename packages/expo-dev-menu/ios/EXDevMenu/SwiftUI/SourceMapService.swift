// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import ObjectiveC

actor SourceMapService {
  typealias DataFetcher = @Sendable (URL) async throws -> (Data, URLResponse)

  private let bundleURLProvider: @Sendable () -> URL?
  private let localBundleURLProvider: (@Sendable () -> URL?)?
  private let dataFetcher: DataFetcher

  init(
    bundleURLProvider: @escaping @Sendable () -> URL? = {
      DevMenuManager.shared.currentAppContext?.bundleURL
    },
    localBundleURLProvider: (@Sendable () -> URL?)? = nil,
    dataFetcher: @escaping DataFetcher = { url in
      try await URLSession.shared.data(from: url)
    }
  ) {
    self.bundleURLProvider = bundleURLProvider
    self.localBundleURLProvider = localBundleURLProvider
    self.dataFetcher = dataFetcher
  }

  private static func isEASCDNURL(_ url: URL) -> Bool {
    return url.host == "assets.eascdn.net"
  }

  nonisolated static func sourceMapURL(for bundleURL: URL) -> URL? {
    guard var components = URLComponents(url: bundleURL, resolvingAgainstBaseURL: false) else {
      return nil
    }

    if components.path.contains(".bundle") {
      components.path = components.path.replacingOccurrences(of: ".bundle", with: ".map")
    } else {
      components.path += ".map"
    }

    return components.url
  }

  func getSourceMapURL() -> URL? {
    guard let bundleURL = bundleURLProvider() else {
      return nil
    }
    return Self.sourceMapURL(for: bundleURL)
  }

  // MARK: - expo-updates Integration via EXUpdatesInterface

  private static func getLaunchAssetURLFromUpdatesController() -> URL? {
    guard let registryClass = NSClassFromString("EXUpdatesControllerRegistry") else {
      return nil
    }

    let sharedInstanceSelector = NSSelectorFromString("sharedInstance")
    guard let metaClass = object_getClass(registryClass),
          class_respondsToSelector(metaClass, sharedInstanceSelector),
          let registry = (registryClass as AnyObject).perform(sharedInstanceSelector)?.takeUnretainedValue(),
          let controller = (registry as AnyObject).value(forKey: "controller"),
          let launchAssetURL = (controller as AnyObject).value(forKey: "launchAssetURL") as? URL else {
      return nil
    }

    return launchAssetURL
  }

  private static func getLaunchAssetURLFromAppController() -> URL? {
    guard let appControllerClass = NSClassFromString("EXUpdatesAppController") else {
      return nil
    }

    let isInitializedSelector = NSSelectorFromString("isInitialized")
    if let metaClass = object_getClass(appControllerClass),
       class_respondsToSelector(metaClass, isInitializedSelector) {
      typealias IsInitializedMethod = @convention(c) (AnyClass, Selector) -> Bool
      let methodIMP = class_getMethodImplementation(metaClass, isInitializedSelector)
      let isInitialized = unsafeBitCast(methodIMP, to: IsInitializedMethod.self)(appControllerClass, isInitializedSelector)
      if !isInitialized {
        return nil
      }
    }

    let sharedInstanceSelector = NSSelectorFromString("sharedInstance")
    guard let metaClass = object_getClass(appControllerClass),
          class_respondsToSelector(metaClass, sharedInstanceSelector),
          let controller = (appControllerClass as AnyObject).perform(sharedInstanceSelector)?.takeUnretainedValue() else {
      return nil
    }

    let launchAssetUrlSelector = NSSelectorFromString("launchAssetUrl")
    if (controller as AnyObject).responds(to: launchAssetUrlSelector),
       let url = (controller as AnyObject).perform(launchAssetUrlSelector)?.takeUnretainedValue() as? URL {
      return url
    }

    return nil
  }

  // MARK: - Source Map Fetching

  func fetchSourceMap() async throws -> SourceMap {
    try Task.checkCancellation()
    let bundleURL = bundleURLProvider()
    var externalError: Error?

    if let bundleURL,
       !bundleURL.isFileURL,
       !Self.isEASCDNURL(bundleURL) {
      do {
        return try await fetchExternalSourceMap(for: bundleURL)
      } catch is CancellationError {
        throw CancellationError()
      } catch {
        externalError = error
      }
    }

    let localBundleURL = localBundleURLProvider?()
      ?? Self.getLaunchAssetURLFromUpdatesController()
      ?? Self.getLaunchAssetURLFromAppController()
    if let localBundleURL, localBundleURL.isFileURL {
      return try extractInlineSourceMapFromLocalFile(localBundleURL)
    }

    if let bundleURL, bundleURL.isFileURL {
      return try extractInlineSourceMapFromLocalFile(bundleURL)
    }

    if let externalError {
      throw externalError
    }

    throw SourceMapError.noSourceMapFound
  }

  private func fetchExternalSourceMap(for bundleURL: URL) async throws -> SourceMap {
    guard let sourceMapURL = Self.sourceMapURL(for: bundleURL) else {
      throw SourceMapError.invalidSourceMapURL
    }

    let (data, response) = try await dataFetcher(sourceMapURL)
    try Task.checkCancellation()

    if let httpResponse = response as? HTTPURLResponse,
       !(200...299).contains(httpResponse.statusCode) {
      throw SourceMapError.httpError(httpResponse.statusCode)
    }

    do {
      return try JSONDecoder().decode(SourceMap.self, from: data)
    } catch {
      throw SourceMapError.parseError(error)
    }
  }

  private func extractInlineSourceMapFromLocalFile(_ fileURL: URL) throws -> SourceMap {
    try Task.checkCancellation()
    let data = try Data(contentsOf: fileURL)

    guard let bundleContent = String(data: data, encoding: .utf8) else {
      throw SourceMapError.noSourceMapFound
    }

    return try Self.extractInlineSourceMap(from: bundleContent)
  }

  nonisolated static func extractInlineSourceMap(from bundleContent: String) throws -> SourceMap {
    let patterns = [
      "//# sourceMappingURL=data:application/json;charset=utf-8;base64,",
      "//# sourceMappingURL=data:application/json;base64,"
    ]

    // Pick the last directive across all patterns so trailing directives win over string literals in bundle code.
    let lastMatch = patterns
      .compactMap { bundleContent.range(of: $0, options: .backwards) }
      .max { $0.lowerBound < $1.lowerBound }

    guard let range = lastMatch else {
      throw SourceMapError.noSourceMapFound
    }

    let base64Start = range.upperBound
    let endIndex = bundleContent[base64Start...].firstIndex(where: { $0.isNewline }) ?? bundleContent.endIndex
    let base64String = String(bundleContent[base64Start..<endIndex])
      .trimmingCharacters(in: .whitespacesAndNewlines)

    guard let decodedData = Data(base64Encoded: base64String) else {
      throw SourceMapError.invalidInlineSourceMap
    }

    do {
      return try JSONDecoder().decode(SourceMap.self, from: decodedData)
    } catch {
      throw SourceMapError.parseError(error)
    }
  }

  // MARK: - File Tree Building

  private final class Node {
    let name: String
    let path: String
    var children: [String: Node] = [:]
    var contentIndex: Int?
    let isDirectory: Bool

    init(name: String, path: String, isDirectory: Bool, contentIndex: Int? = nil) {
      self.name = name
      self.path = path
      self.isDirectory = isDirectory
      self.contentIndex = contentIndex
    }
  }

  func buildFileTree(from sourceMap: SourceMap) async -> [FileTreeNode] {
    let root = Node(name: "", path: "", isDirectory: true)

    for (index, sourcePath) in sourceMap.sources.enumerated() {
      insertPath(sourcePath, contentIndex: index, into: root)
    }

    let nodes = root.children.values.map { convertToNode($0) }
    let sorted = sortNodes(nodes)
    let collapsed = collapseSingleChildFolders(sorted)

    let directories = collapsed.filter { $0.isDirectory }
    if directories.count == 1, let mainDir = directories.first {
      return mainDir.children
    }

    return collapsed
  }

  private func convertToNode(_ builder: Node) -> FileTreeNode {
    FileTreeNode(
      name: builder.name,
      path: builder.path,
      isDirectory: builder.isDirectory,
      children: builder.children.values.map { convertToNode($0) },
      contentIndex: builder.contentIndex
    )
  }

  private func collapseSingleChildFolders(_ nodes: [FileTreeNode]) -> [FileTreeNode] {
    return nodes.map { node in
      var current = node

      while current.isDirectory && current.children.count == 1 && current.children[0].isDirectory && current.name != ".." {
        let child = current.children[0]
        current = FileTreeNode(
          name: child.name,
          path: child.path,
          isDirectory: true,
          children: child.children,
          contentIndex: nil
        )
      }

      if current.isDirectory && !current.children.isEmpty {
        var collapsed = current
        collapsed.children = collapseSingleChildFolders(current.children)
        return collapsed
      }

      return current
    }
  }

  private func insertPath(_ path: String, contentIndex: Int, into parent: Node) {
    var components = path.split(separator: "/").map(String.init)
    guard !components.isEmpty else { return }

    if let last = components.last, last.hasPrefix("app?ctx=") {
      return
    }

    components = components.flatMap { $0 == "node_modules" ? ["..", "modules"] : [$0] }

    var current = parent
    let lastIndex = components.count - 1

    for (index, component) in components.enumerated() {
      let isLast = index == lastIndex

      if let existing = current.children[component] {
        current = existing
      } else {
        let newNode = Node(
          name: component,
          path: components[0...index].joined(separator: "/"),
          isDirectory: !isLast,
          contentIndex: isLast ? contentIndex : nil
        )
        current.children[component] = newNode
        current = newNode
      }
    }
  }

  private func sortNodes(_ nodes: [FileTreeNode]) -> [FileTreeNode] {
    var sorted = nodes.sorted { node1, node2 in
      if node1.isDirectory != node2.isDirectory {
        return node1.isDirectory
      }
      return node1.name.localizedCaseInsensitiveCompare(node2.name) == .orderedAscending
    }

    for i in sorted.indices {
      sorted[i].children = sortNodes(sorted[i].children)
    }

    return sorted
  }
}
