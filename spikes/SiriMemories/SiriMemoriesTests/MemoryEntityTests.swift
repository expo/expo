import CoreSpotlight
import Foundation
import Testing

@testable import SiriMemories

@MainActor
struct MemoryEntityTests {
  private let store: MemoryStore

  init() throws {
    store = MemoryStore(container: try MemoryStore.makeContainer(inMemory: true), now: SteppingClock().next)
  }

  @Test func entityCopiesTheMemoryFields() throws {
    let memory = try store.add(title: "Parking", body: "Level 3, spot 42", tags: ["car", "parking"])
    try store.update(memory, title: "Parking", body: "Level 2, spot 7", tags: ["car", "parking"], isPrivate: false)

    let entity = MemoryEntity(memory)

    #expect(entity.id == memory.id)
    #expect(entity.title == "Parking")
    #expect(entity.body == "Level 2, spot 7")
    #expect(entity.tags == ["car", "parking"])
    #expect(entity.createdAt == memory.createdAt)
    #expect(entity.updatedAt == memory.updatedAt)
    #expect(entity.updatedAt > entity.createdAt)
  }

  @Test func spotlightItemHoldsTheTitleAndTagsButNotTheText() throws {
    let memory = try store.add(title: "Ingrids bursdag", body: "3. mars", tags: ["familie", "bursdag"])

    let attributes = CSSearchableItem(appEntity: MemoryEntity(memory)).attributeSet

    #expect(attributes.title == "Ingrids bursdag")
    #expect(attributes.keywords == ["familie", "bursdag"])
    #expect(attributes.textContent == nil)
  }

  @Test func allEntitiesLeavesOutPrivateMemories() throws {
    try store.add(title: "Parking", body: "", tags: [])
    try store.add(title: "Wifi password", body: "", tags: [], isPrivate: true)
    try store.add(title: "Dentist", body: "", tags: [])

    #expect(try store.allEntities().map(\.title) == ["Dentist", "Parking"])
  }

  @Test func entitiesMatchingStopsAtTheSiriResultLimit() throws {
    for number in 1...(MemoryStore.siriResultLimit + 2) {
      try store.add(title: "Note \(number)", body: "", tags: [])
    }

    #expect(try store.entities(matching: "note").count == MemoryStore.siriResultLimit)
  }

  @Test func queryFindsEntitiesByIDWithoutPrivateOrUnknownOnes() async throws {
    let open = try store.add(title: "Parking", body: "", tags: [])
    let secret = try store.add(title: "Wifi password", body: "", tags: [], isPrivate: true)
    let query = MemoryEntityQuery()
    query.store = store

    let entities = try await query.entities(for: [open.id, secret.id, UUID()])

    #expect(entities.map(\.id) == [open.id])
  }

  @Test func queryFindsEntitiesByStringBestMatchFirstWithoutPrivateOnes() async throws {
    try store.add(title: "Birthday party", body: "", tags: [])
    try store.add(title: "Ingrid's birthday", body: "3 March", tags: ["family"])
    try store.add(title: "Ingrid's wifi", body: "", tags: [], isPrivate: true)
    try store.add(title: "Parking", body: "", tags: [])
    let query = MemoryEntityQuery()
    query.store = store

    let entities = try await query.entities(matching: "Ingrid birthday")

    #expect(entities.map(\.title) == ["Ingrid's birthday", "Birthday party"])
  }
}
