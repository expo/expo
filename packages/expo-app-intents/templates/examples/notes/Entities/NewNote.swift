import AppIntents

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// A note that Siri writes from what the person says, for `AddNoteIntent` to save. A generable
/// entity is filled in by Siri's model, so the property descriptions tell it what to write.
@available(iOS 27.3, macOS 27.3, *)
struct NewNote: GenerableEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "New Note"

  @Property(title: "Title", description: "A short name for the note, such as \"Packing list\".")
  var title: String

  @Property(title: "Text", description: "Everything the note should say, in the person's own words.")
  var text: String

  init() {
    title = ""
    text = ""
  }

  var displayRepresentation: DisplayRepresentation {
    return DisplayRepresentation(title: "\(title)")
  }
}
#endif
