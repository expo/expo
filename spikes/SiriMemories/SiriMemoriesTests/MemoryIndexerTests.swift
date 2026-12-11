import Foundation
import Testing

@testable import SiriMemories

@MainActor
struct MemoryIndexerTests {
  private let store: MemoryStore
  private let index = RecordingIndex()
  private let indexer: MemoryIndexer

  init() throws {
    store = MemoryStore(container: try MemoryStore.makeContainer(inMemory: true), now: SteppingClock().next)
    indexer = MemoryIndexer(store: store, index: index)
  }

  @Test func reindexReplacesTheIndexWithMemoriesThatAreNotPrivate() async throws {
    try store.add(title: "Parking", body: "", tags: [])
    try store.add(title: "Wifi password", body: "", tags: [], isPrivate: true)

    await indexer.reindex().value

    #expect(await index.replacements.map { $0.map(\.title) } == [["Parking"]])
  }

  @Test func reindexDropsAMemoryThatBecamePrivate() async throws {
    let memory = try store.add(title: "Parking", body: "", tags: [])
    await indexer.reindex().value

    try store.update(memory, title: memory.title, body: memory.body, tags: memory.tags, isPrivate: true)
    await indexer.reindex().value

    #expect(await index.replacements.map { $0.map(\.title) } == [["Parking"], []])
  }

  @Test func startReindexesAfterEverySave() async throws {
    indexer.start()
    try await index.waitForReplacement { $0.isEmpty }

    try store.add(title: "Parking", body: "", tags: [])

    try await index.waitForReplacement { $0.map(\.title) == ["Parking"] }
  }
}

private actor RecordingIndex: MemorySearchIndex {
  private(set) var replacements: [[MemoryEntity]] = []

  func replaceAll(with entities: [MemoryEntity]) async throws {
    replacements.append(entities)
  }

  /// The indexer reindexes from a notification, so a test cannot await that reindex directly.
  func waitForReplacement(
    matching isExpected: @Sendable ([MemoryEntity]) -> Bool,
    sourceLocation: SourceLocation = #_sourceLocation
  ) async throws {
    let deadline = ContinuousClock.now + .seconds(5)
    while ContinuousClock.now < deadline {
      if replacements.contains(where: isExpected) { return }
      try await Task.sleep(for: .milliseconds(10))
    }
    Issue.record("No matching index replacement in 5 seconds. Replacements: \(replacements.map { $0.map(\.title) })", sourceLocation: sourceLocation)
  }
}
