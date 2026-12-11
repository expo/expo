import Foundation
import SwiftData

/// The only place that changes memories, so the app and App Intents behave the same.
@MainActor
final class MemoryStore {
  let context: ModelContext
  private let now: () -> Date

  init(context: ModelContext, now: @escaping () -> Date = { .now }) {
    self.context = context
    self.now = now
  }

  nonisolated static func makeContainer(inMemory: Bool) throws -> ModelContainer {
    let configuration = ModelConfiguration(isStoredInMemoryOnly: inMemory)
    return try ModelContainer(for: Memory.self, configurations: configuration)
  }

  @discardableResult
  func add(title: String, body: String, tags: [String], isPrivate: Bool = false) throws -> Memory {
    let memory = insert(title: title, body: body, tags: tags, isPrivate: isPrivate, createdAt: now())
    try context.save()
    return memory
  }

  func update(_ memory: Memory, title: String, body: String, tags: [String], isPrivate: Bool) throws {
    memory.title = title
    memory.body = body
    memory.tags = tags
    memory.isPrivate = isPrivate
    memory.updatedAt = now()
    try context.save()
  }

  func delete(_ memory: Memory) throws {
    context.delete(memory)
    try context.save()
  }

  func memory(id: UUID) throws -> Memory? {
    var descriptor = FetchDescriptor<Memory>(predicate: #Predicate { $0.id == id })
    descriptor.fetchLimit = 1
    return try context.fetch(descriptor).first
  }

  func all() throws -> [Memory] {
    try context.fetch(FetchDescriptor(sortBy: [SortDescriptor(\.createdAt, order: .reverse)]))
  }

  /// SwiftData predicates cannot search inside `tags`, so matching runs in memory.
  func search(_ query: String) throws -> [Memory] {
    let query = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !query.isEmpty else { return try all() }
    return try all().filter { memory in
      memory.title.localizedStandardContains(query)
        || memory.body.localizedStandardContains(query)
        || memory.tags.contains { $0.localizedStandardContains(query) }
    }
  }

  /// Seeds once per install, so memories the user deletes do not come back.
  func seedIfNeeded(defaults: UserDefaults = .standard) throws {
    let key = "didSeedSampleMemories"
    guard !defaults.bool(forKey: key) else { return }

    let start = now()
    for (age, sample) in Self.samples.enumerated() {
      insert(
        title: sample.title,
        body: sample.body,
        tags: sample.tags,
        isPrivate: sample.isPrivate,
        createdAt: start.addingTimeInterval(-Double(age) * 86_400)
      )
    }
    try context.save()
    defaults.set(true, forKey: key)
  }

  @discardableResult
  private func insert(title: String, body: String, tags: [String], isPrivate: Bool, createdAt: Date) -> Memory {
    let memory = Memory(
      title: title,
      body: body,
      createdAt: createdAt,
      updatedAt: createdAt,
      tags: tags,
      isPrivate: isPrivate
    )
    context.insert(memory)
    return memory
  }

  private static let samples: [(title: String, body: String, tags: [String], isPrivate: Bool)] = [
    ("Doctor's appointment", "Dr. Hansen on 14 January at 09:30. Bring the vaccination card.", ["health", "appointment"], false),
    ("Favourite restaurant", "Trattoria Da Enzo. Order the cacio e pepe and ask for a table by the window.", ["food", "restaurant"], false),
    ("Home wifi password", "Network: HomeNet. Password: correct-horse-battery-staple.", ["home", "wifi"], true),
    ("Parking spot", "Level 3, spot 42, near the blue elevator.", ["car", "parking"], false),
    ("Ingrid's birthday", "My sister's birthday is 3 March. She likes books and dark chocolate.", ["family", "birthday"], false),
  ]
}
