import AppIntents
internal import ExpoAppIntents

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// A Siri tool that saves a new memory without opening the app. The `addMemory` JavaScript task
/// saves the memory, publishes the memories with `setEntityCatalogAsync('memory', ...)`, and returns
/// the new memory's id. An error that the task throws is what Siri tells the person.
///
/// The tool returns the memory and no dialog: Siri speaks a tool's dialog instead of its own answer.
@available(iOS 27.3, macOS 27.3, *)
struct AddMemoryIntent: ToolIntent {
  static let title: LocalizedStringResource = "Add Memory"
  static let description = IntentDescription(
    "Saves a fact that the person asks the app to remember, such as a birthday, an appointment, a place or a preference. Returns the saved memory."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(
    title: "Memory",
    description: "The memory to save: a short title and the complete fact as text."
  )
  var memory: NewMemory

  func perform() async throws -> some IntentResult & ReturnsValue<MemoryEntity> {
    let result = try await AppIntentDispatcher.shared.runBackgroundTask(
      name: "addMemory",
      params: ["title": .string(memory.title), "text": .string(memory.text)]
    )
    let record = try await AppIntentEntityStore.shared.entity(ofKind: "memory", from: result)
    return .result(value: MemoryEntity(record: record))
  }
}
#endif
