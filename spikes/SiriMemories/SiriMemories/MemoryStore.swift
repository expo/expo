import Foundation
import SwiftData

/// The only place that changes memories, so the app and App Intents behave the same.
@MainActor
final class MemoryStore {
  let container: ModelContainer
  private let now: () -> Date

  var context: ModelContext { container.mainContext }

  init(container: ModelContainer, now: @escaping () -> Date = { .now }) {
    self.container = container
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

  func memories(ids: [UUID], includePrivate: Bool) throws -> [Memory] {
    let predicate = includePrivate
      ? #Predicate<Memory> { ids.contains($0.id) }
      : #Predicate<Memory> { ids.contains($0.id) && !$0.isPrivate }
    return try context.fetch(FetchDescriptor(predicate: predicate))
  }

  func all(includePrivate: Bool) throws -> [Memory] {
    let predicate: Predicate<Memory>? = includePrivate ? nil : #Predicate { !$0.isPrivate }
    return try context.fetch(FetchDescriptor(predicate: predicate, sortBy: [SortDescriptor(\.createdAt, order: .reverse)]))
  }

  /// SwiftData predicates cannot search inside `tags`, so matching runs in memory.
  func search(_ query: String, includePrivate: Bool) throws -> [Memory] {
    let query = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !query.isEmpty else { return try all(includePrivate: includePrivate) }
    return try all(includePrivate: includePrivate).filter { memory in
      memory.title.localizedStandardContains(query)
        || memory.body.localizedStandardContains(query)
        || memory.tags.contains { $0.localizedStandardContains(query) }
    }
  }

  /// Siri sends loose phrases such as "Ingrid birthday", so a memory matches when it has any word
  /// of the query. More words, and words in the title or tags, rank higher.
  func bestMatches(for query: String, includePrivate: Bool, limit: Int) throws -> [Memory] {
    let words = Self.searchWords(in: query)
    let candidates = try all(includePrivate: includePrivate)
    guard !words.isEmpty else { return Array(candidates.prefix(limit)) }

    return candidates
      .map { (memory: $0, score: Self.score($0, words: words)) }
      .filter { $0.score > 0 }
      .sorted { ($0.score, $0.memory.createdAt) > ($1.score, $1.memory.createdAt) }
      .prefix(limit)
      .map(\.memory)
  }

  /// Leaves out single letters, so the "s" of "Ingrid's" does not match almost every memory.
  private static func searchWords(in query: String) -> [String] {
    query
      .split { !$0.isLetter && !$0.isNumber }
      .map(String.init)
      .filter { $0.count > 1 }
  }

  private static func score(_ memory: Memory, words: [String]) -> Int {
    words.reduce(0) { score, word in
      score
        + (memory.title.localizedStandardContains(word) ? 3 : 0)
        + (memory.tags.contains { $0.localizedStandardContains(word) } ? 2 : 0)
        + (memory.body.localizedStandardContains(word) ? 1 : 0)
    }
  }

  /// Seeds once per install, so memories the user deletes do not come back. The launch argument
  /// `-resetMemories YES` deletes every memory and seeds again, so UI tests and Siri evaluations
  /// start from known data.
  func seedIfNeeded(defaults: UserDefaults = .standard) throws {
    let key = "didSeedSampleMemories"
    if defaults.bool(forKey: "resetMemories") {
      try context.delete(model: Memory.self)
    } else if defaults.bool(forKey: key) {
      return
    }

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
