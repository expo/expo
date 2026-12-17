import AppIntents

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// A memory that Siri writes from what the person says, for `AddMemoryIntent` to save. A generable
/// entity is filled in by Siri's model, so the property descriptions tell it what to write.
@available(iOS 27.3, macOS 27.3, *)
struct NewMemory: GenerableEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "New Memory"

  @Property(
    title: "Title",
    description: "A short name for the memory, such as \"Ingrid's birthday\" or \"Parking spot\"."
  )
  var title: String

  @Property(
    title: "Text",
    description: "The fact to remember, complete and in the person's own words."
  )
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
