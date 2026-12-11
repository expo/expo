import CoreSpotlight
import OSLog
import SwiftData

protocol MemorySearchIndex: Sendable {
  func replaceAll(with entities: [MemoryEntity]) async throws
}

/// Spotlight's semantic index, which Siri searches to find memories.
struct SpotlightIndex: MemorySearchIndex {
  func replaceAll(with entities: [MemoryEntity]) async throws {
    let index = CSSearchableIndex.default()
    try await index.deleteAppEntities(ofType: MemoryEntity.self)
    try await index.indexSearchableItems(entities.map(\.searchableItem))
  }
}

/// Keeps the search index equal to the memories that are not private.
@MainActor
final class MemoryIndexer {
  private let store: MemoryStore
  private let index: any MemorySearchIndex
  private var lastReindex: Task<Void, Never>?
  private var saveObserver: (any NSObjectProtocol)?

  init(store: MemoryStore, index: any MemorySearchIndex = SpotlightIndex()) {
    self.store = store
    self.index = index
  }

  /// Reindexes now and after every save, from the app or from an intent.
  func start() {
    guard saveObserver == nil else { return }
    saveObserver = NotificationCenter.default.addObserver(
      forName: ModelContext.didSave,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated { _ = self?.reindex() }
    }
    reindex()
  }

  /// Replaces the whole index, so a deleted memory or one made private leaves it without a record
  /// of what was indexed before. The list is small, so this stays cheap.
  @discardableResult
  func reindex() -> Task<Void, Never> {
    let previous = lastReindex
    let task = Task {
      // One reindex at a time, each reading the store when it starts. Otherwise an older
      // reindex could finish last and put back a memory that a newer save made private.
      await previous?.value
      do {
        try await index.replaceAll(with: store.allEntities())
      } catch {
        Self.logger.error("Could not update the Spotlight index: \(error)")
      }
    }
    lastReindex = task
    return task
  }

  private static let logger = Logger(subsystem: "dev.chrfalch.SiriMemories", category: "spotlight")
}
