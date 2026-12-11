import AppIntents

enum MemoryIntentError: Error, CustomLocalizedStringResourceConvertible {
  case memoryNotFound
  case missingTitle
  case missingText
  case unsupportedNoteFeature

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .memoryNotFound: "Det minnet er ikke tilgjengelig. Det er slettet eller gjort privat."
    case .missingTitle: "Et minne må ha en tittel."
    case .missingText: "Den nye teksten i et minne kan ikke være tom."
    case .unsupportedNoteFeature: "Minner kan ikke festes, ha vedlegg eller ligge i mapper. Lagre bare tittel og tekst."
    }
  }
}

/// The notes schema has pinning, attachments, and folders. Memories have none of them.
private func refuseUnsupportedNoteFeatures(attachments: [IntentFile]?, isPinned: Bool?, folder: MemoryFolderEntity?) throws {
  if isPinned == true || attachments?.isEmpty == false || folder != nil {
    throw MemoryIntentError.unsupportedNoteFeature
  }
}

@AppIntent(.tool)
struct SearchMemoriesIntent: AppIntent {
  static let title: LocalizedStringResource = "Søk i minner"
  static let description = IntentDescription(
    "Søker i minnene personen har lagret: personlige fakta som bursdager, avtaler, personer, steder og preferanser. Returnerer de beste treffene først."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(
    title: "Søkeord",
    description: "Nøkkelordene du skal se etter, for eksempel et navn, et sted eller et tema. Eksempel: \"Ingrid bursdag\"."
  )
  var query: String

  @Dependency var store: MemoryStore

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<[MemoryEntity]> {
    // No dialog: Siri speaks a tool's dialog verbatim as its whole answer, so a dialog hides the facts.
    .result(value: try store.entities(matching: query))
  }
}

@AppIntent(.tool)
struct GetMemoryIntent: AppIntent {
  static let title: LocalizedStringResource = "Hent minne"
  static let description = IntentDescription("Returnerer ett lagret minne med tittel, tekst, stikkord og dato.")
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Minne", description: "Minnet som skal leses. Finn det først med Søk i minner.")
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

@AppIntent(schema: .notes.createNote)
struct AddMemoryIntent {
  static let title: LocalizedStringResource = "Legg til minne"
  static let description = IntentDescription(
    "Lagrer et nytt minne, for eksempel noe personen ber deg huske. Returnerer det lagrede minnet."
  )
  static let supportedModes: IntentModes = .background

  var name: AttributedString
  var content: AttributedString?
  var attachments: [IntentFile]
  var isPinned: Bool
  var folder: MemoryFolderEntity?

  @Dependency var store: MemoryStore

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<MemoryEntity> {
    let title = String(name.characters).trimmingCharacters(in: .whitespacesAndNewlines)
    guard !title.isEmpty else { throw MemoryIntentError.missingTitle }
    try refuseUnsupportedNoteFeatures(attachments: attachments, isPinned: isPinned, folder: folder)
    let body = content.map { String($0.characters) } ?? ""

    let saved = try store.add(title: title, body: body, tags: [])
    return .result(value: MemoryEntity(saved))
  }
}

/// The notes schema's update cannot change a note's text, so this intent renames a memory.
/// Oppdater minne changes the text.
@AppIntent(schema: .notes.updateNote)
struct RenameMemoryIntent {
  static let title: LocalizedStringResource = "Gi minne nytt navn"
  static let description = IntentDescription(
    "Endrer tittelen på et lagret minne. Teksten og stikkordene blir ikke endret. Returnerer det oppdaterte minnet."
  )
  static let supportedModes: IntentModes = .background

  var target: MemoryEntity
  var name: AttributedString?
  var attachments: [IntentFile]?
  var isPinned: Bool?
  var folder: MemoryFolderEntity?

  @Dependency var store: MemoryStore

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<MemoryEntity> {
    try refuseUnsupportedNoteFeatures(attachments: attachments, isPinned: isPinned, folder: folder)
    guard let saved = try store.memories(ids: [target.id], includePrivate: false).first else {
      throw MemoryIntentError.memoryNotFound
    }
    if let name {
      let title = String(name.characters).trimmingCharacters(in: .whitespacesAndNewlines)
      guard !title.isEmpty else { throw MemoryIntentError.missingTitle }
      try store.update(saved, title: title, body: saved.body, tags: saved.tags, isPrivate: saved.isPrivate)
    }
    return .result(value: MemoryEntity(saved))
  }
}

@AppIntent(.tool)
struct UpdateMemoryIntent: AppIntent {
  static let title: LocalizedStringResource = "Oppdater minne"
  static let description = IntentDescription(
    "Erstatter teksten i et lagret minne. Tittelen og stikkordene blir ikke endret. Returnerer det oppdaterte minnet."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(title: "Minne", description: "Minnet som skal endres. Finn det først med Søk i minner.")
  var memory: MemoryEntity

  @Parameter(
    title: "Ny tekst",
    description: "Hele den nye teksten. Den erstatter den gamle teksten, så ta med alle detaljer som fortsatt stemmer."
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
