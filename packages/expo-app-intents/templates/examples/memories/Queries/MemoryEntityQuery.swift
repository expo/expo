import AppIntents
internal import ExpoAppIntents

#if canImport(AppIntents, _version: 301.2) && !os(tvOS) // iOS 27.3 SDK
/// Resolves the memories that Siri found in Spotlight from the catalog that JavaScript publishes.
@available(iOS 27.3, macOS 27.3, *)
struct MemoryEntityQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [MemoryEntity] {
    return try await AppIntentEntityStore.shared.entities(ofKind: "memory", matching: identifiers)
      .map(MemoryEntity.init(record:))
  }

  func suggestedEntities() async throws -> [MemoryEntity] {
    return try await AppIntentEntityStore.shared.entities(ofKind: "memory")
      .map(MemoryEntity.init(record:))
  }
}
#endif
