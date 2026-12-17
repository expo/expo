import AppIntents
internal import ExpoAppIntents

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// A Siri tool that replaces the text of a note without opening the app. The `updateNote` JavaScript
/// task changes the note, publishes the notes again, and returns the note's id.
///
/// The tool returns the note and no dialog: Siri speaks a tool's dialog instead of its own answer.
@available(iOS 27.3, macOS 27.3, *)
struct UpdateNoteIntent: ToolIntent {
  static let title: LocalizedStringResource = "Update Note"
  static let description = IntentDescription(
    "Replaces the text of a note. The title does not change. Returns the updated note."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Note", description: "The note to change.")
  var note: NoteEntity

  @Parameter(
    title: "New Text",
    description: "The complete new text. It replaces the old text, so keep every detail that is still true."
  )
  var text: String

  func perform() async throws -> some IntentResult & ReturnsValue<NoteEntity> {
    let result = try await AppIntentDispatcher.shared.runBackgroundTask(
      name: "updateNote",
      params: ["id": .string(note.id), "text": .string(text)]
    )
    let record = try await AppIntentEntityStore.shared.entity(ofKind: "note", from: result)
    return .result(value: NoteEntity(record: record))
  }
}
#endif
