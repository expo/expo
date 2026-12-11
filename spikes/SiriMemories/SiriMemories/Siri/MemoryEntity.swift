import AppIntents
import CoreSpotlight
import Foundation

/// A memory as Siri and Spotlight see it.
struct MemoryEntity: IndexedEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Memory"
  static let defaultQuery = MemoryEntityQuery()

  let id: UUID

  @Property(title: "Title", description: "A short name for the memory, such as \"Ingrid's birthday\" or \"Parking spot\".", indexingKey: \.title)
  var title: String

  // The text holds the details, so Siri asks for an unlock before it uses them. The title stays
  // readable, so Siri can still say what it found.
  @Property(title: "Text", description: "The fact the person asked the app to remember, in their own words.", authenticationPolicy: .requiresAuthentication, indexingKey: \.textContent)
  var body: String

  @Property(title: "Tags", description: "Short words that group the memory, such as \"family\" or \"health\".", indexingKey: \.keywords)
  var tags: [String]

  @Property(title: "Created", description: "When the person saved the memory.", indexingKey: \.contentCreationDate)
  var createdAt: Date

  @Property(title: "Last Updated", description: "When the memory last changed.", visibility: .internal)
  var updatedAt: Date

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }

  init(_ memory: Memory) {
    id = memory.id
    title = memory.title
    body = memory.body
    tags = memory.tags
    createdAt = memory.createdAt
    updatedAt = memory.updatedAt
  }
}

struct MemoryEntityQuery: EntityStringQuery {
  @Dependency var store: MemoryStore

  @MainActor
  func entities(for identifiers: [MemoryEntity.ID]) async throws -> [MemoryEntity] {
    try store.entities(for: identifiers)
  }

  @MainActor
  func entities(matching string: String) async throws -> [MemoryEntity] {
    try store.entities(matching: string)
  }
}

/// Siri-facing reads. Each one leaves out private memories, so they never reach Siri or Spotlight.
extension MemoryStore {
  static let siriResultLimit = 10

  func allEntities() throws -> [MemoryEntity] {
    try all(includePrivate: false).map(MemoryEntity.init)
  }

  func entities(for ids: [UUID]) throws -> [MemoryEntity] {
    try memories(ids: ids, includePrivate: false).map(MemoryEntity.init)
  }

  func entities(matching query: String) throws -> [MemoryEntity] {
    try bestMatches(for: query, includePrivate: false, limit: Self.siriResultLimit).map(MemoryEntity.init)
  }
}
