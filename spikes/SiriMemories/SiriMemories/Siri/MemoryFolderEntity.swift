import AppIntents
import Foundation

/// The notes schema requires a folder type. Memories have no folders, so none exist.
@AppEntity(schema: .notes.folder)
struct MemoryFolderEntity {
  static let defaultQuery = MemoryFolderQuery()

  let id: String
  var name: String
  var parentFolder: MemoryFolderEntity?
  var account: MemoryAccountEntity?

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct MemoryFolderQuery: EntityStringQuery {
  func entities(for identifiers: [MemoryFolderEntity.ID]) async throws -> [MemoryFolderEntity] { [] }
  func entities(matching string: String) async throws -> [MemoryFolderEntity] { [] }
}

/// The folder schema requires an account type. Memories have no accounts, so none exist.
@AppEntity(schema: .notes.account)
struct MemoryAccountEntity {
  static let defaultQuery = MemoryAccountQuery()

  let id: String
  var name: String

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct MemoryAccountQuery: EntityQuery {
  func entities(for identifiers: [MemoryAccountEntity.ID]) async throws -> [MemoryAccountEntity] { [] }
}
