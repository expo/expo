import AppIntents

enum MemoryIntentError: Error, CustomLocalizedStringResourceConvertible {
  case memoryNotFound
  case missingTitle
  case missingText

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .memoryNotFound: "That memory is not available. It was deleted or made private."
    case .missingTitle: "A memory needs a title."
    case .missingText: "The new text of a memory cannot be empty."
    }
  }
}

@AppIntent(.tool)
struct SearchMemoriesIntent: AppIntent {
  static let title: LocalizedStringResource = "Search Memories"
  static let description = IntentDescription(
    "Searches the memories the person saved: personal facts such as birthdays, appointments, people, places, and preferences. Returns the best matches first."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(
    title: "Query",
    description: "The key words to look for, such as a name, a place, or a topic. For example: \"Ingrid birthday\"."
  )
  var query: String

  @Dependency var store: MemoryStore

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<[MemoryEntity]> & ProvidesDialog {
    let memories = try store.entities(matching: query)
    let dialog: IntentDialog = memories.isEmpty ? "There is no memory about \(query)." : "Here is what you saved."
    return .result(value: memories, dialog: dialog)
  }
}

@AppIntent(.tool)
struct GetMemoryIntent: AppIntent {
  static let title: LocalizedStringResource = "Get Memory"
  static let description = IntentDescription("Returns one saved memory with its title, text, tags, and date.")
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Memory", description: "The memory to read. Find it with Search Memories first.")
  var memory: MemoryEntity

  @Dependency var store: MemoryStore

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<MemoryEntity> {
    // Siri can hold an entity from earlier in the conversation. Read it again, so later edits
    // count and a memory made private since then stays hidden.
    guard let current = try store.entities(for: [memory.id]).first else {
      throw MemoryIntentError.memoryNotFound
    }
    return .result(value: current)
  }
}

@AppIntent(.tool)
struct AddMemoryIntent: AppIntent {
  static let title: LocalizedStringResource = "Add Memory"
  static let description = IntentDescription(
    "Saves a new memory, such as a fact the person asks you to remember. Returns the saved memory."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(
    title: "Memory",
    description: "The memory to save: a short title, the complete fact as the text, and a few tags."
  )
  var memory: NewMemory

  @Dependency var store: MemoryStore

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<MemoryEntity> {
    let title = memory.title.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !title.isEmpty else { throw MemoryIntentError.missingTitle }
    let tags = memory.tags
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }

    let saved = try store.add(title: title, body: memory.body, tags: tags)
    return .result(value: MemoryEntity(saved))
  }
}

@AppIntent(.tool)
struct UpdateMemoryIntent: AppIntent {
  static let title: LocalizedStringResource = "Update Memory"
  static let description = IntentDescription(
    "Replaces the text of a saved memory. The title and tags stay the same. Returns the updated memory."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Memory", description: "The memory to change. Find it with Search Memories first.")
  var memory: MemoryEntity

  @Parameter(
    title: "New Text",
    description: "The complete new text. It replaces the old text, so keep every detail that is still true."
  )
  var newBody: String

  @Dependency var store: MemoryStore

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<MemoryEntity> {
    guard !newBody.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
      throw MemoryIntentError.missingText
    }
    guard let saved = try store.memories(ids: [memory.id], includePrivate: false).first else {
      throw MemoryIntentError.memoryNotFound
    }
    try store.update(saved, title: saved.title, body: newBody, tags: saved.tags, isPrivate: saved.isPrivate)
    return .result(value: MemoryEntity(saved))
  }
}
