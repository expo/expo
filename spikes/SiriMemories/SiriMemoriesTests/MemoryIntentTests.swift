import Foundation
import Testing

@testable import SiriMemories

@MainActor
struct MemoryIntentTests {
  private let store: MemoryStore

  init() throws {
    store = MemoryStore(container: try MemoryStore.makeContainer(inMemory: true), now: SteppingClock().next)
  }

  @Test func searchReturnsBestMatchesFirstWithoutPrivateMemories() async throws {
    try store.add(title: "Birthday party", body: "", tags: [])
    try store.add(title: "Ingrid's birthday", body: "3 March", tags: ["family"])
    try store.add(title: "Ingrid's wifi", body: "", tags: [], isPrivate: true)
    try store.add(title: "Parking", body: "", tags: [])
    let intent = SearchMemoriesIntent()
    intent.store = store
    intent.query = "Ingrid birthday"

    let result = try await intent.perform()

    #expect(result.value?.map(\.name) == ["Ingrid's birthday", "Birthday party"])
  }

  @Test func searchStopsAtTheSiriResultLimit() async throws {
    for number in 1...(MemoryStore.siriResultLimit + 2) {
      try store.add(title: "Note \(number)", body: "", tags: [])
    }
    let intent = SearchMemoriesIntent()
    intent.store = store
    intent.query = "note"

    let result = try await intent.perform()

    #expect(result.value?.count == MemoryStore.siriResultLimit)
  }

  @Test func getReturnsTheMemoryAsItIsNow() async throws {
    let memory = try store.add(title: "Parking", body: "Level 3", tags: ["car"])
    let intent = GetMemoryIntent()
    intent.store = store
    intent.memory = MemoryEntity(memory)
    try store.update(memory, title: "Parking", body: "Level 2", tags: ["car"], isPrivate: false)

    let result = try await intent.perform()

    #expect(result.value?.id == memory.id)
    #expect(result.value?.content == "Level 2")
  }

  @Test func getRefusesAMemoryThatIsNowPrivate() async throws {
    let memory = try store.add(title: "Wifi password", body: "HomeNet", tags: [])
    let intent = GetMemoryIntent()
    intent.store = store
    intent.memory = MemoryEntity(memory)
    try store.update(memory, title: memory.title, body: memory.body, tags: memory.tags, isPrivate: true)

    await #expect(throws: MemoryIntentError.memoryNotFound) {
      try await intent.perform()
    }
  }

  @Test func addCreatesAMemoryThatIsNotPrivate() async throws {
    let intent = addIntent(name: "  Ingrid's birthday ", content: "My sister's birthday is 3 March.")

    let result = try await intent.perform()

    let saved = try #require(try store.all(includePrivate: true).first)
    #expect(try store.all(includePrivate: true).count == 1)
    #expect(saved.title == "Ingrid's birthday")
    #expect(saved.body == "My sister's birthday is 3 March.")
    #expect(saved.tags == [])
    #expect(saved.isPrivate == false)
    #expect(result.value?.id == saved.id)
  }

  @Test func addSavesEmptyTextWithoutContent() async throws {
    let intent = addIntent(name: "Locker code", content: nil)

    _ = try await intent.perform()

    #expect(try store.all(includePrivate: true).map(\.body) == [""])
  }

  @Test(arguments: ["", "   "])
  func addRefusesAMemoryWithoutATitle(name: String) async throws {
    let intent = addIntent(name: name, content: "Something")

    await #expect(throws: MemoryIntentError.missingTitle) {
      try await intent.perform()
    }
    #expect(try store.all(includePrivate: true).isEmpty)
  }

  @Test func addRefusesToPin() async throws {
    let intent = addIntent(name: "Locker code", content: "4512")
    intent.isPinned = true

    await #expect(throws: MemoryIntentError.unsupportedNoteFeature) {
      try await intent.perform()
    }
    #expect(try store.all(includePrivate: true).isEmpty)
  }

  @Test func renameChangesOnlyTheTitle() async throws {
    let memory = try store.add(title: "Parking", body: "Level 3, spot 42", tags: ["car"])
    let createdAt = memory.createdAt
    let intent = renameIntent(memory, name: " Parking at work ")

    let result = try await intent.perform()

    let saved = try #require(try store.memories(ids: [memory.id], includePrivate: true).first)
    #expect(saved.title == "Parking at work")
    #expect(saved.body == "Level 3, spot 42")
    #expect(saved.tags == ["car"])
    #expect(saved.isPrivate == false)
    #expect(saved.updatedAt > createdAt)
    #expect(result.value?.name == "Parking at work")
  }

  @Test func renameWithoutANameReturnsTheMemoryUnchanged() async throws {
    let memory = try store.add(title: "Parking", body: "Level 3", tags: [])
    let updatedAt = memory.updatedAt
    let intent = renameIntent(memory, name: nil)

    let result = try await intent.perform()

    #expect(result.value?.name == "Parking")
    #expect(memory.updatedAt == updatedAt)
  }

  @Test(arguments: ["", "  \n "])
  func renameRefusesAnEmptyTitle(name: String) async throws {
    let memory = try store.add(title: "Parking", body: "", tags: [])
    let intent = renameIntent(memory, name: name)

    await #expect(throws: MemoryIntentError.missingTitle) {
      try await intent.perform()
    }
    #expect(memory.title == "Parking")
  }

  @Test func renameRefusesToPin() async throws {
    let memory = try store.add(title: "Parking", body: "", tags: [])
    let intent = renameIntent(memory, name: nil)
    intent.isPinned = true

    await #expect(throws: MemoryIntentError.unsupportedNoteFeature) {
      try await intent.perform()
    }
  }

  @Test func renameRefusesAMemoryThatIsNowPrivate() async throws {
    let memory = try store.add(title: "Wifi password", body: "HomeNet", tags: [])
    let intent = renameIntent(memory, name: "Changed by Siri")
    try store.update(memory, title: memory.title, body: memory.body, tags: memory.tags, isPrivate: true)

    await #expect(throws: MemoryIntentError.memoryNotFound) {
      try await intent.perform()
    }
    #expect(try store.memories(ids: [memory.id], includePrivate: true).first?.title == "Wifi password")
  }

  @Test func updateReplacesOnlyTheBody() async throws {
    let memory = try store.add(title: "Doctor's appointment", body: "14 January at 09:30", tags: ["health"])
    let createdAt = memory.createdAt
    let intent = UpdateMemoryIntent()
    intent.store = store
    intent.memory = MemoryEntity(memory)
    intent.newBody = "14 January at 10:00"

    let result = try await intent.perform()

    let saved = try #require(try store.memories(ids: [memory.id], includePrivate: true).first)
    #expect(saved.title == "Doctor's appointment")
    #expect(saved.body == "14 January at 10:00")
    #expect(saved.tags == ["health"])
    #expect(saved.isPrivate == false)
    #expect(saved.updatedAt > createdAt)
    #expect(result.value?.content == "14 January at 10:00")
  }

  @Test(arguments: ["", "  \n "])
  func updateRefusesEmptyText(newBody: String) async throws {
    let memory = try store.add(title: "Parking", body: "Level 3, spot 42", tags: [])
    let intent = UpdateMemoryIntent()
    intent.store = store
    intent.memory = MemoryEntity(memory)
    intent.newBody = newBody

    await #expect(throws: MemoryIntentError.missingText) {
      try await intent.perform()
    }
    #expect(memory.body == "Level 3, spot 42")
  }

  @Test func updateRefusesAMemoryThatIsNowPrivate() async throws {
    let memory = try store.add(title: "Wifi password", body: "HomeNet", tags: [])
    let intent = UpdateMemoryIntent()
    intent.store = store
    intent.memory = MemoryEntity(memory)
    intent.newBody = "Changed by Siri"
    try store.update(memory, title: memory.title, body: memory.body, tags: memory.tags, isPrivate: true)

    await #expect(throws: MemoryIntentError.memoryNotFound) {
      try await intent.perform()
    }
    #expect(try store.memories(ids: [memory.id], includePrivate: true).first?.body == "HomeNet")
  }

  private func addIntent(name: String, content: String?) -> AddMemoryIntent {
    let intent = AddMemoryIntent()
    intent.store = store
    intent.name = AttributedString(name)
    intent.content = content.map { AttributedString($0) }
    intent.attachments = []
    intent.isPinned = false
    intent.folder = nil
    return intent
  }

  private func renameIntent(_ memory: Memory, name: String?) -> RenameMemoryIntent {
    let intent = RenameMemoryIntent()
    intent.store = store
    intent.target = MemoryEntity(memory)
    intent.name = name.map { AttributedString($0) }
    intent.attachments = nil
    intent.isPinned = nil
    intent.folder = nil
    return intent
  }
}
