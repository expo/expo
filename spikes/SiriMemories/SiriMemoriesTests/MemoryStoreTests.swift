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
    store = MemoryStore(container: container, now: clock.next)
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

    #expect(try store.all(includePrivate: true).map(\.title) == ["Third", "Second", "First"])
  }

  @Test func updateChangesFieldsAndUpdatedAt() throws {
    let memory = try store.add(title: "Old", body: "old body", tags: ["a"])
    let createdAt = memory.createdAt

    try store.update(memory, title: "New", body: "new body", tags: ["b", "c"], isPrivate: true)

    let fetched = try #require(try store.memories(ids: [memory.id], includePrivate: true).first)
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

    #expect(try store.all(includePrivate: true).map(\.id) == [kept.id])
    #expect(try store.memories(ids: [removed.id], includePrivate: true).isEmpty)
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

    #expect(try store.search(query, includePrivate: true).map(\.title) == [expectedTitle])
  }

  @Test(arguments: ["CAFÉ", "cafe", "Cafe", "CAFE"])
  func searchIgnoresCaseAndDiacritics(query: String) throws {
    try store.add(title: "Café Rouge", body: "", tags: [])
    try store.add(title: "Unrelated", body: "", tags: [])

    #expect(try store.search(query, includePrivate: true).map(\.title) == ["Café Rouge"])
  }

  @Test func searchIgnoresDiacriticsInTags() throws {
    try store.add(title: "Lunch", body: "", tags: ["Crème brûlée"])

    #expect(try store.search("creme brulee", includePrivate: true).map(\.title) == ["Lunch"])
  }

  @Test func searchReturnsMatchesNewestFirst() throws {
    try store.add(title: "Old note", body: "", tags: [])
    try store.add(title: "Skip", body: "", tags: [])
    try store.add(title: "New note", body: "", tags: [])

    #expect(try store.search("note", includePrivate: true).map(\.title) == ["New note", "Old note"])
  }

  @Test func searchWithoutMatchesReturnsNothing() throws {
    try store.add(title: "Parking", body: "", tags: [])

    #expect(try store.search("wifi", includePrivate: true).isEmpty)
  }

  @Test(arguments: ["", "   "])
  func emptySearchReturnsAllNewestFirst(query: String) throws {
    try store.add(title: "First", body: "", tags: [])
    try store.add(title: "Second", body: "", tags: [])

    #expect(try store.search(query, includePrivate: true).map(\.title) == ["Second", "First"])
  }

  @Test func allLeavesOutPrivateMemoriesUnlessAsked() throws {
    try store.add(title: "Parking", body: "", tags: [])
    try store.add(title: "Wifi password", body: "", tags: [], isPrivate: true)

    #expect(try store.all(includePrivate: false).map(\.title) == ["Parking"])
    #expect(try store.all(includePrivate: true).map(\.title) == ["Wifi password", "Parking"])
  }

  @Test func searchLeavesOutPrivateMemoriesUnlessAsked() throws {
    try store.add(title: "Wifi at the office", body: "", tags: [])
    try store.add(title: "Wifi at home", body: "", tags: [], isPrivate: true)

    #expect(try store.search("wifi", includePrivate: false).map(\.title) == ["Wifi at the office"])
    #expect(try store.search("wifi", includePrivate: true).map(\.title) == ["Wifi at home", "Wifi at the office"])
  }

  @Test func memoriesByIDsLeavesOutPrivateMemoriesAndUnknownIDs() throws {
    let open = try store.add(title: "Parking", body: "", tags: [])
    let secret = try store.add(title: "Wifi password", body: "", tags: [], isPrivate: true)
    let ids = [open.id, secret.id, UUID()]

    #expect(Set(try store.memories(ids: ids, includePrivate: false).map(\.id)) == [open.id])
    #expect(Set(try store.memories(ids: ids, includePrivate: true).map(\.id)) == [open.id, secret.id])
  }

  @Test func bestMatchesFindsMemoriesThatShareAnyWordOfTheQuery() throws {
    try store.add(title: "Ingrid's birthday", body: "3 March", tags: [])
    try store.add(title: "Parking", body: "Level 3", tags: [])

    #expect(try store.bestMatches(for: "When is Ingrid birthday?", includePrivate: true, limit: 10).map(\.title) == ["Ingrid's birthday"])
  }

  @Test func bestMatchesRanksTitleAboveTagsAboveBody() throws {
    try store.add(title: "Dentist", body: "", tags: [])
    try store.add(title: "Tagged", body: "", tags: ["dentist"])
    try store.add(title: "Mentioned", body: "Call the dentist", tags: [])

    #expect(try store.bestMatches(for: "dentist", includePrivate: true, limit: 10).map(\.title) == ["Dentist", "Tagged", "Mentioned"])
  }

  @Test func bestMatchesRanksMemoriesThatMatchMoreWordsFirst() throws {
    try store.add(title: "Ingrid's birthday", body: "", tags: [])
    try store.add(title: "Birthday party", body: "", tags: [])

    #expect(try store.bestMatches(for: "Ingrid birthday", includePrivate: true, limit: 10).map(\.title) == ["Ingrid's birthday", "Birthday party"])
  }

  @Test func bestMatchesBreaksTiesNewestFirst() throws {
    try store.add(title: "Old note", body: "", tags: [])
    try store.add(title: "New note", body: "", tags: [])

    #expect(try store.bestMatches(for: "note", includePrivate: true, limit: 10).map(\.title) == ["New note", "Old note"])
  }

  @Test func bestMatchesStopsAtTheLimit() throws {
    for number in 1...4 { try store.add(title: "Note \(number)", body: "", tags: []) }

    #expect(try store.bestMatches(for: "note", includePrivate: true, limit: 3).map(\.title) == ["Note 4", "Note 3", "Note 2"])
  }

  @Test func bestMatchesLeavesOutPrivateMemoriesUnlessAsked() throws {
    try store.add(title: "Wifi at the office", body: "", tags: [])
    try store.add(title: "Wifi at home", body: "", tags: [], isPrivate: true)

    #expect(try store.bestMatches(for: "wifi", includePrivate: false, limit: 10).map(\.title) == ["Wifi at the office"])
    #expect(try store.bestMatches(for: "wifi", includePrivate: true, limit: 10).count == 2)
  }

  @Test(arguments: ["", "  ", "?"])
  func bestMatchesWithoutWordsReturnsNewestUpToTheLimit(query: String) throws {
    try store.add(title: "First", body: "", tags: [])
    try store.add(title: "Second", body: "", tags: [])
    try store.add(title: "Third", body: "", tags: [])

    #expect(try store.bestMatches(for: query, includePrivate: true, limit: 2).map(\.title) == ["Third", "Second"])
  }

  @Test func seedingRunsOnlyOnce() throws {
    let defaults = try #require(UserDefaults(suiteName: "MemoryStoreTests-\(UUID())"))

    try store.seedIfNeeded(defaults: defaults)
    let seeded = try store.all(includePrivate: true)
    #expect(seeded.count == 5)
    #expect(seeded.contains { $0.isPrivate })

    try store.seedIfNeeded(defaults: defaults)
    #expect(try store.all(includePrivate: true).count == 5)

    for memory in seeded { try store.delete(memory) }
    try store.seedIfNeeded(defaults: defaults)
    #expect(try store.all(includePrivate: true).isEmpty)
  }

  @Test func seedingWithTheResetArgumentReplacesEveryMemoryWithTheSamples() throws {
    let defaults = try #require(UserDefaults(suiteName: "MemoryStoreTests-\(UUID())"))
    try store.seedIfNeeded(defaults: defaults)
    let samples = try store.all(includePrivate: true).map(\.title)
    try store.delete(try #require(try store.all(includePrivate: true).first))
    try store.add(title: "Locker code", body: "4512", tags: [])

    // A launch argument such as `-resetMemories YES` reaches UserDefaults as a string.
    defaults.set("YES", forKey: "resetMemories")
    try store.seedIfNeeded(defaults: defaults)

    #expect(try store.all(includePrivate: true).map(\.title) == samples)
  }
}

@Test func tagListParsesCommaSeparatedText() {
  #expect(TagList.parse(" family,  birthday ,, ") == ["family", "birthday"])
  #expect(TagList.parse("") == [])
  #expect(TagList.format(["family", "birthday"]) == "family, birthday")
}
