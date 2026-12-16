// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import Combine

@MainActor
class SourceMapExplorerViewModel: ObservableObject {
  @Published var loadingState: SourceMapLoadingState = .idle
  @Published var fileTree: [FileTreeNode] = []
  @Published var searchText: String = ""

  private let service: SourceMapService
  private(set) var sourceMap: SourceMap?

  init(service: SourceMapService = SourceMapService()) {
    self.service = service
  }

  var filteredFileTree: [FileTreeNode] {
    guard !searchText.isEmpty else { return fileTree }
    return findMatchingFiles(in: fileTree, searchText: searchText.lowercased())
  }

  func loadSourceMap() async {
    switch loadingState {
    case .loaded, .loading:
      return
    case .idle, .error:
      break
    }

    loadingState = .loading

    do {
      let sourceMap = try await service.fetchSourceMap()
      try Task.checkCancellation()
      let fileTree = await service.buildFileTree(from: sourceMap)
      try Task.checkCancellation()
      self.sourceMap = sourceMap
      self.fileTree = fileTree
      loadingState = .loaded(sourceMap)
    } catch is CancellationError {
      loadingState = .idle
    } catch let error as SourceMapError {
      loadingState = .error(error)
    } catch {
      loadingState = .error(.networkError(error))
    }
  }

  private func findMatchingFiles(in nodes: [FileTreeNode], searchText: String) -> [FileTreeNode] {
    var results: [FileTreeNode] = []

    for node in nodes {
      if node.isDirectory {
        results.append(contentsOf: findMatchingFiles(in: node.children, searchText: searchText))
      } else if node.searchableName.contains(searchText) || node.searchablePath.contains(searchText) {
        results.append(node)
      }
    }

    return results
  }
}
