import AppIntents
internal import ExpoAppIntents

#if canImport(AppIntents, _version: 301.2) && !os(tvOS) // iOS 27.3 SDK
/// A Siri tool that saves a new memory. The `addMemory` JavaScript task publishes the memories before it
/// returns the new memory's id. The tool has no dialog, because Siri speaks a dialog instead of its own answer.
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
