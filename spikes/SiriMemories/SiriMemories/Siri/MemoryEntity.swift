import AppIntents
import CoreSpotlight
import Foundation

/// A memory as Siri and Spotlight see it.
struct MemoryEntity: IndexedEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Minne"
  static let defaultQuery = MemoryEntityQuery()

  let id: UUID

  @Property(title: "Tittel", description: "Et kort navn på minnet, for eksempel \"Ingrids bursdag\" eller \"Parkeringsplass\".", indexingKey: \.title)
  var title: String

  // The text holds the details, so Siri asks for an unlock before it uses them. The title stays
  // readable, so Siri can still say what it found. No indexing key: Spotlight would hold the text
  // without that unlock.
  @Property(title: "Tekst", description: "Det personen ba appen om å huske, med personens egne ord.", authenticationPolicy: .requiresAuthentication)
  var body: String

  @Property(title: "Stikkord", description: "Korte ord som grupperer minnet, for eksempel \"familie\" eller \"helse\".", indexingKey: \.keywords)
  var tags: [String]

  @Property(title: "Opprettet", description: "Når personen lagret minnet.", indexingKey: \.contentCreationDate)
  var createdAt: Date

  @Property(title: "Sist endret", description: "Når minnet sist ble endret.", visibility: .internal)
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
