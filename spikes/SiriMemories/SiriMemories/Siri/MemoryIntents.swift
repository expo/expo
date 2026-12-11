import AppIntents

enum MemoryIntentError: Error, CustomLocalizedStringResourceConvertible {
  case memoryNotFound
  case missingTitle
  case missingText

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .memoryNotFound: "Det minnet er ikke tilgjengelig. Det er slettet eller gjort privat."
    case .missingTitle: "Et minne må ha en tittel."
    case .missingText: "Den nye teksten i et minne kan ikke være tom."
    }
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
  func perform() async throws -> some IntentResult & ReturnsValue<[MemoryEntity]> & ProvidesDialog {
    let memories = try store.entities(matching: query)
    let dialog: IntentDialog = memories.isEmpty ? "Det finnes ikke noe minne om \(query)." : "Her er det du har lagret."
    return .result(value: memories, dialog: dialog)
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

@AppIntent(.tool)
struct AddMemoryIntent: AppIntent {
  static let title: LocalizedStringResource = "Legg til minne"
  static let description = IntentDescription(
    "Lagrer et nytt minne, for eksempel noe personen ber deg huske. Returnerer det lagrede minnet."
  )
  static let supportedModes: IntentModes = .background

  @Parameter(
    title: "Minne",
    description: "Minnet som skal lagres: en kort tittel, hele opplysningen som tekst og noen få stikkord."
  )
  var memory: NewMemory

  @Dependency var store: MemoryStore

  @MainActor
  func perform() async throws -> some IntentResult & ReturnsValue<MemoryEntity> {
    let title = memory.title.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !title.isEmpty else { throw MemoryIntentError.missingTitle }
    let tags = memory.tags
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }

    let saved = try store.add(title: title, body: memory.body, tags: tags)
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
