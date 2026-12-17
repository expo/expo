import AppIntents
internal import ExpoAppIntents

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// Resolves the notes that Siri found in Spotlight from the catalog that JavaScript publishes.
@available(iOS 27.3, macOS 27.3, *)
struct NoteEntityQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [NoteEntity] {
    return try await AppIntentEntityStore.shared.entities(ofKind: "note", matching: identifiers)
      .map(NoteEntity.init(record:))
  }

  func suggestedEntities() async throws -> [NoteEntity] {
    return try await AppIntentEntityStore.shared.entities(ofKind: "note")
      .map(NoteEntity.init(record:))
  }
}
#endif
