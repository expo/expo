import AppIntents
import CoreSpotlight
import Foundation

/// A memory as Siri and Spotlight see it, in the shape of a note.
@AppEntity(schema: .notes.note)
struct MemoryEntity: IndexedEntity {
  static let defaultQuery = MemoryEntityQuery()

  let id: UUID

  @Property(title: "Tittel", description: "Et kort navn på minnet, for eksempel \"Ingrids bursdag\" eller \"Parkeringsplass\".", indexingKey: \.displayName)
  var name: AttributedString

  // The text holds the details, so Siri asks for an unlock before it uses them. The title stays
  // readable, so Siri can still say what it found.
  @Property(title: "Tekst", description: "Det personen ba appen om å huske, med personens egne ord.", authenticationPolicy: .requiresAuthentication)
  var content: AttributedString?

  @Property(title: "Stikkord", description: "Korte ord som grupperer minnet, for eksempel \"familie\" eller \"helse\".", indexingKey: \.keywords)
  var tags: [String]

  @Property(title: "Opprettet", description: "Når personen lagret minnet.", indexingKey: \.contentCreationDate)
  var creationDate: Date?

  @Property(title: "Sist endret", description: "Når minnet sist ble endret.", visibility: .internal)
  var modificationDate: Date?

  var attachments: [IntentFile]
  var isPinned: Bool
  var folder: MemoryFolderEntity?

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

  /// The notes schema indexes `content` as `textContent`, even with no indexing key on it.
  /// Spotlight would then hold the text without the unlock that `content` asks for.
  var searchableItem: CSSearchableItem {
    let item = CSSearchableItem(appEntity: self)
    item.attributeSet.textContent = nil
    return item
  }

  init(_ memory: Memory) {
    id = memory.id
    name = AttributedString(memory.title)
    content = AttributedString(memory.body)
    tags = memory.tags
    creationDate = memory.createdAt
    modificationDate = memory.updatedAt
    attachments = []
    isPinned = false
    folder = nil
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
