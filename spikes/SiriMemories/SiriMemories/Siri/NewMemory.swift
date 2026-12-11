import AppIntents

/// A memory that Siri fills in from what the person says, for `AddMemoryIntent` to save.
@AppEntity(.generable)
struct NewMemory: TransientAppEntity {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Nytt minne"

  @Property(title: "Tittel", description: "Et kort navn på minnet, for eksempel \"Ingrids bursdag\" eller \"Parkeringsplass\".")
  var title: String

  @Property(title: "Tekst", description: "Det som skal huskes, fullstendig og med personens egne ord.")
  var body: String

  @Property(title: "Stikkord", description: "Ett til tre korte ord med små bokstaver som grupperer minnet, for eksempel \"familie\" eller \"helse\".")
  var tags: [String]

  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }

  init() {
    title = ""
    body = ""
    tags = []
  }
}
