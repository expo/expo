import Foundation
import SwiftData
import Testing

@testable import SiriMemories

@MainActor
struct MemoryStoreTests {
  private let container: ModelContainer
  private let clock = SteppingClock()
  private let store: MemoryStore

  init() throws {
    container = try MemoryStore.makeContainer(inMemory: true)
    store = MemoryStore(context: container.mainContext, now: clock.next)
  }

  @Test func addStoresFieldsAndDefaultsToNotPrivate() throws {
    let memory = try store.add(title: "Parking", body: "Level 3, spot 42", tags: ["car"])

    #expect(memory.title == "Parking")
    #expect(memory.body == "Level 3, spot 42")
    #expect(memory.tags == ["car"])
    #expect(memory.isPrivate == false)
    #expect(memory.createdAt == memory.updatedAt)
  }

  @Test func addSavesSoOtherContextsSeeTheMemory() throws {
    let memory = try store.add(title: "Parking", body: "", tags: [])

    let otherContext = ModelContext(container)
    let fetched = try otherContext.fetch(FetchDescriptor<Memory>())
    #expect(fetched.map(\.id) == [memory.id])
  }

  @Test func allReturnsNewestFirst() throws {
    try store.add(title: "First", body: "", tags: [])
    try store.add(title: "Second", body: "", tags: [])
    try store.add(title: "Third", body: "", tags: [])

    #expect(try store.all().map(\.title) == ["Third", "Second", "First"])
  }

  @Test func updateChangesFieldsAndUpdatedAt() throws {
    let memory = try store.add(title: "Old", body: "old body", tags: ["a"])
    let createdAt = memory.createdAt

    try store.update(memory, title: "New", body: "new body", tags: ["b", "c"], isPrivate: true)

    let fetched = try #require(try store.memory(id: memory.id))
    #expect(fetched.title == "New")
    #expect(fetched.body == "new body")
    #expect(fetched.tags == ["b", "c"])
    #expect(fetched.isPrivate)
    #expect(fetched.createdAt == createdAt)
    #expect(fetched.updatedAt > createdAt)
  }

  @Test func deleteRemovesOnlyThatMemory() throws {
    let kept = try store.add(title: "Keep", body: "", tags: [])
    let removed = try store.add(title: "Remove", body: "", tags: [])

    try store.delete(removed)

    #expect(try store.all().map(\.id) == [kept.id])
    #expect(try store.memory(id: removed.id) == nil)
  }

  @Test func memoryByIDFindsTheMatchAndReturnsNilForUnknownIDs() throws {
    try store.add(title: "Other", body: "", tags: [])
    let memory = try store.add(title: "Target", body: "", tags: [])

    #expect(try store.memory(id: memory.id)?.title == "Target")
    #expect(try store.memory(id: UUID()) == nil)
  }

  @Test(arguments: [
    ("birthday", "Anna's birthday"),
    ("Garage", "Parking"),
    ("family", "Dinner"),
  ])
  func searchMatchesTitleBodyAndTags(query: String, expectedTitle: String) throws {
    try store.add(title: "Anna's birthday", body: "", tags: [])
    try store.add(title: "Parking", body: "Garage level 3", tags: [])
    try store.add(title: "Dinner", body: "", tags: ["family"])
    try store.add(title: "Unrelated", body: "nothing here", tags: ["misc"])

    #expect(try store.search(query).map(\.title) == [expectedTitle])
  }

  @Test(arguments: ["CAFÉ", "cafe", "Cafe", "CAFE"])
  func searchIgnoresCaseAndDiacritics(query: String) throws {
    try store.add(title: "Café Rouge", body: "", tags: [])
    try store.add(title: "Unrelated", body: "", tags: [])

    #expect(try store.search(query).map(\.title) == ["Café Rouge"])
  }

  @Test func searchIgnoresDiacriticsInTags() throws {
    try store.add(title: "Lunch", body: "", tags: ["Crème brûlée"])

    #expect(try store.search("creme brulee").map(\.title) == ["Lunch"])
  }

  @Test func searchReturnsMatchesNewestFirst() throws {
    try store.add(title: "Old note", body: "", tags: [])
    try store.add(title: "Skip", body: "", tags: [])
    try store.add(title: "New note", body: "", tags: [])

    #expect(try store.search("note").map(\.title) == ["New note", "Old note"])
  }

  @Test func searchWithoutMatchesReturnsNothing() throws {
    try store.add(title: "Parking", body: "", tags: [])

    #expect(try store.search("wifi").isEmpty)
  }

  @Test(arguments: ["", "   "])
  func emptySearchReturnsAllNewestFirst(query: String) throws {
    try store.add(title: "First", body: "", tags: [])
    try store.add(title: "Second", body: "", tags: [])

    #expect(try store.search(query).map(\.title) == ["Second", "First"])
  }

  @Test func seedingRunsOnlyOnce() throws {
    let defaults = try #require(UserDefaults(suiteName: "MemoryStoreTests-\(UUID())"))

    try store.seedIfNeeded(defaults: defaults)
    let seeded = try store.all()
    #expect(seeded.count == 5)
    #expect(seeded.contains { $0.isPrivate })

    try store.seedIfNeeded(defaults: defaults)
    #expect(try store.all().count == 5)

    for memory in seeded { try store.delete(memory) }
    try store.seedIfNeeded(defaults: defaults)
    #expect(try store.all().isEmpty)
  }
}

@Test func tagListParsesCommaSeparatedText() {
  #expect(TagList.parse(" family,  birthday ,, ") == ["family", "birthday"])
  #expect(TagList.parse("") == [])
  #expect(TagList.format(["family", "birthday"]) == "family, birthday")
}

private final class SteppingClock {
  private var current = Date(timeIntervalSinceReferenceDate: 0)

  func next() -> Date {
    current += 60
    return current
  }
}
