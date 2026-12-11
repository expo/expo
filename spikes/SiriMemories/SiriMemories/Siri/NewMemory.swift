import AppIntents

/// A memory that Siri fills in from what the person says, for `AddMemoryIntent` to save.
@AppEntity(.generable)
struct NewMemory: TransientAppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "New Memory"

  @Property(title: "Title", description: "A short name for the memory, such as \"Ingrid's birthday\" or \"Parking spot\".")
  var title: String

  @Property(title: "Text", description: "The fact to remember, complete and in the person's own words.")
  var body: String

  @Property(title: "Tags", description: "One to three short lowercase words that group the memory, such as \"family\" or \"health\".")
  var tags: [String]

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }

  init() {
    title = ""
    body = ""
    tags = []
  }
}
