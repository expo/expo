import AppIntents
internal import ExpoAppIntents

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// A Siri tool that saves a new note without opening the app. The `addNote` JavaScript task saves
/// the note, publishes the notes with `setEntityCatalogAsync('note', ...)`, and returns the new
/// note's id. An error that the task throws is what Siri tells the person.
///
/// The tool returns the note and no dialog: Siri speaks a tool's dialog instead of its own answer.
@available(iOS 27.3, macOS 27.3, *)
struct AddNoteIntent: ToolIntent {
  static let title: LocalizedStringResource = "Add Note"
  static let description = IntentDescription("Saves a new note. Returns the saved note.")
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Note", description: "The note to save: a short title and the full text.")
  var note: NewNote

  func perform() async throws -> some IntentResult & ReturnsValue<NoteEntity> {
    let result = try await AppIntentDispatcher.shared.runBackgroundTask(
      name: "addNote",
      params: ["title": .string(note.title), "text": .string(note.text)]
    )
    let record = try await AppIntentEntityStore.shared.entity(ofKind: "note", from: result)
    return .result(value: NoteEntity(record: record))
  }
}
#endif
