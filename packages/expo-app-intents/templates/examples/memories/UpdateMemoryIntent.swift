import AppIntents
internal import ExpoAppIntents

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// A Siri tool that replaces the text of a memory without opening the app. The `updateMemory`
/// JavaScript task changes the memory, publishes the memories again, and returns the memory's id.
///
/// The tool returns the memory and no dialog: Siri speaks a tool's dialog instead of its own answer.
@available(iOS 27.3, macOS 27.3, *)
struct UpdateMemoryIntent: ToolIntent {
  static let title: LocalizedStringResource = "Update Memory"
  static let description = IntentDescription(
    "Replaces the text of a saved memory when a fact changes. The title does not change. Returns the updated memory."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Memory", description: "The saved memory to change.")
  var memory: MemoryEntity

  @Parameter(
    title: "New Text",
    description: "The complete new text. It replaces the old text, so keep every detail that is still true."
  )
  var text: String

  func perform() async throws -> some IntentResult & ReturnsValue<MemoryEntity> {
    let result = try await AppIntentDispatcher.shared.runBackgroundTask(
      name: "updateMemory",
      params: ["id": .string(memory.id), "text": .string(text)]
    )
    let record = try await AppIntentEntityStore.shared.entity(ofKind: "memory", from: result)
    return .result(value: MemoryEntity(record: record))
  }
}
#endif
