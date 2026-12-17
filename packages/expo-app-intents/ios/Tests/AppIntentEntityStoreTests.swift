import ExpoModulesTestCore
import Foundation
import Testing

@testable import ExpoAppIntents
@testable import ExpoModulesCore

/// Serialized because every test works in the same `#file`-named UserDefaults suite.
@Suite("AppIntentEntityStore", .serialized)
struct AppIntentEntityStoreTests {
  private static let trailStorageKey = "dev.expo.appintents.entities.trail"

  private let store: AppIntentEntityStore
  private let defaults: UserDefaults

  init() throws {
    defaults = try #require(UserDefaults(suiteName: #file))
    defaults.removePersistentDomain(forName: #file)
    store = AppIntentEntityStore(userDefaultsSuiteName: #file)
  }

  @Test
  func `sets and reads a catalog`() async throws {
    try await store.setCatalog(
      kind: "trail",
      entities: [
        AppIntentEntityRecord(
          id: "t1",
          title: "Eagle Peak",
          subtitle: "5 km",
          synonyms: ["eagle"],
          metadata: ["difficulty": "moderate"]
        ),
        AppIntentEntityRecord(id: "t2", title: "Lake Loop", subtitle: nil, synonyms: []),
      ]
    )

    let all = try await store.entities(ofKind: "trail")
    #expect(all.map(\.id) == ["t1", "t2"])
    #expect(all[0].title == "Eagle Peak")
    #expect(all[0].subtitle == "5 km")
    #expect(all[0].synonyms == ["eagle"])
    #expect(all[0].metadata == ["difficulty": "moderate"])
    #expect(all[1].subtitle == nil)
    #expect(all[1].metadata == [:])
  }

  @Test
  func `setCatalog reports whether anything changed`() async throws {
    let records = [
      AppIntentEntityRecord(
        id: "t1",
        title: "Eagle Peak",
        subtitle: "5 km",
        synonyms: ["eagle"],
        metadata: ["difficulty": "moderate", "region": "north"]
      )
    ]

    let firstWrite = try await store.setCatalog(kind: "trail", entities: records)
    #expect(firstWrite, "the first write introduces a catalog")

    let identicalWrite = try await store.setCatalog(kind: "trail", entities: records)
    #expect(!identicalWrite, "republishing the same catalog is not a change")

    var changed = records
    changed[0].title = "Eagle Peak Trail"
    let changedWrite = try await store.setCatalog(kind: "trail", entities: changed)
    #expect(changedWrite, "a different catalog is a change")
    #expect(records.map(\.title) == ["Eagle Peak"], "the original records are untouched")

    let readBack = try await store.entities(ofKind: "trail")
    #expect(readBack.map(\.title) == ["Eagle Peak Trail"])
  }

  @Test
  func `setCatalog is stable across metadata ordering`() async throws {
    // Encoding uses sorted keys, so two records whose metadata was built in a different order
    // must still compare as unchanged. Without that, dictionary ordering would make every write
    // look like a change.
    let first = AppIntentEntityRecord(
      id: "t1",
      title: "Eagle Peak",
      subtitle: nil,
      synonyms: [],
      metadata: ["a": "1", "b": "2", "c": "3"]
    )
    var reordered: [String: String] = [:]
    reordered["c"] = "3"
    reordered["b"] = "2"
    reordered["a"] = "1"
    let second = AppIntentEntityRecord(
      id: "t1",
      title: "Eagle Peak",
      subtitle: nil,
      synonyms: [],
      metadata: reordered
    )

    let firstWrite = try await store.setCatalog(kind: "trail", entities: [first])
    #expect(firstWrite)

    let reorderedWrite = try await store.setCatalog(kind: "trail", entities: [second])
    #expect(!reorderedWrite, "metadata insertion order must not count as a change")
  }

  @Test
  func `hideInSpotlight round-trips and counts as a change`() async throws {
    let visible = AppIntentEntityRecord(id: "t1", title: "Eagle Peak", subtitle: nil, synonyms: [])
    #expect(!visible.hideInSpotlight, "entities are indexed unless told otherwise")

    let firstWrite = try await store.setCatalog(kind: "trail", entities: [visible])
    #expect(firstWrite)

    // Flipping the flag has to register as a change, or the index would never be rebuilt.
    let hidden = AppIntentEntityRecord(
      id: "t1",
      title: "Eagle Peak",
      subtitle: nil,
      synonyms: [],
      metadata: [:],
      hideInSpotlight: true
    )
    let hiddenWrite = try await store.setCatalog(kind: "trail", entities: [hidden])
    #expect(hiddenWrite, "hiding an entity is a catalog change")

    let readBack = try await store.entities(ofKind: "trail")
    #expect(readBack.map(\.hideInSpotlight) == [true])

    let repeatWrite = try await store.setCatalog(kind: "trail", entities: [hidden])
    #expect(!repeatWrite, "republishing the same flag is not a change")
  }

  @Test
  func `filters entities by matching identifiers`() async throws {
    try await store.setCatalog(
      kind: "trail",
      entities: [
        AppIntentEntityRecord(id: "t1", title: "A", subtitle: nil, synonyms: []),
        AppIntentEntityRecord(id: "t2", title: "B", subtitle: nil, synonyms: []),
      ]
    )

    let matching = try await store.entities(ofKind: "trail", matching: ["t2"])
    #expect(matching.map(\.id) == ["t2"])
  }

  @Test
  func `an unknown kind is empty`() async throws {
    let entities = try await store.entities(ofKind: "missing")
    #expect(entities.isEmpty)
  }

  /// A `try?` here used to hand back an empty catalog, which is exactly what an unpublished kind looks
  /// like: Siri would offer nothing and the developer would never learn why.
  @Test
  func `entities reports an undecodable catalog instead of returning it empty`() async {
    defaults.set(Data("not json at all".utf8), forKey: Self.trailStorageKey)

    await #expect(throws: (any Error).self) {
      _ = try await store.entities(ofKind: "trail")
    }
  }

  /// Publishing the kind again has to recover, because the catalog is owned by JavaScript.
  @Test
  func `setCatalog replaces an undecodable catalog`() async throws {
    defaults.set(Data("not json at all".utf8), forKey: Self.trailStorageKey)

    try await store.setCatalog(
      kind: "trail",
      entities: [AppIntentEntityRecord(id: "t1", title: "Eagle Peak")]
    )

    let readBack = try await store.entities(ofKind: "trail")
    #expect(readBack.map(\.id) == ["t1"])
  }

  /// Required record fields reject missing keys, but an explicit empty string is just as
  /// unresolvable, and so is a string made only of whitespace.
  @Test
  func `setCatalog rejects an empty or blank identifier or title`() async throws {
    for invalid in [
      AppIntentEntityRecord(id: "", title: "No id"),
      AppIntentEntityRecord(id: " ", title: "Blank id"),
      AppIntentEntityRecord(id: "t1", title: ""),
      AppIntentEntityRecord(id: "t1", title: "\n"),
    ] {
      await #expect(throws: AppIntentEntityInvalidFieldException.self) {
        try await store.setCatalog(kind: "trail", entities: [invalid])
      }
    }

    let stored = try await store.entities(ofKind: "trail")
    #expect(stored.isEmpty, "a rejected catalog must not be stored")
  }

  /// The kind names the catalog that app-target `EntityQuery` implementations read, so a blank kind
  /// stores a catalog no query ever finds. Entities get this validation; the kind needs it too.
  @Test
  func `setCatalog rejects a blank kind`() async throws {
    for blankKind in ["", " ", "\n"] {
      await #expect(
        throws: AppIntentEntityCatalogKindException.self,
        "expected setCatalog to reject the blank kind '\(blankKind)'"
      ) {
        try await store.setCatalog(
          kind: blankKind,
          entities: [AppIntentEntityRecord(id: "t1", title: "A")]
        )
      }
    }
  }

  /// Two entities with one id cannot both be resolved, so the catalog is ambiguous as a whole.
  @Test
  func `setCatalog rejects duplicate identifiers`() async throws {
    await #expect(throws: AppIntentEntityDuplicateIdException.self) {
      try await store.setCatalog(
        kind: "trail",
        entities: [
          AppIntentEntityRecord(id: "t1", title: "Eagle Peak"),
          AppIntentEntityRecord(id: "t1", title: "Lake Loop"),
        ]
      )
    }

    let stored = try await store.entities(ofKind: "trail")
    #expect(stored.isEmpty, "a rejected catalog must not be stored")
  }

  @Test
  func `finds an entity by its id`() async throws {
    try await store.setCatalog(
      kind: "trail",
      entities: [
        AppIntentEntityRecord(id: "t1", title: "Eagle Peak"),
        AppIntentEntityRecord(id: "t2", title: "Lake Loop"),
      ]
    )

    let entity = try await store.entity(ofKind: "trail", id: "t2")
    #expect(entity.title == "Lake Loop")
  }

  @Test(arguments: [
    AppIntentValue.string("t2"),
    .object(["id": "t2", "title": "Lake Loop", "length": 5]),
  ])
  func `finds the entity a task result names`(result: AppIntentValue) async throws {
    try await store.setCatalog(
      kind: "trail",
      entities: [
        AppIntentEntityRecord(id: "t1", title: "Eagle Peak"),
        AppIntentEntityRecord(id: "t2", title: "Lake Loop"),
      ]
    )

    let entity = try await store.entity(ofKind: "trail", from: result)
    #expect(entity.id == "t2")
  }

  @Test
  func `explains an id the catalog does not have`() async throws {
    try await store.setCatalog(kind: "trail", entities: [AppIntentEntityRecord(id: "t1", title: "Eagle Peak")])

    for lookup in [
      { try await store.entity(ofKind: "trail", id: "t9") },
      { try await store.entity(ofKind: "trail", from: .object(["id": "t9"])) },
    ] as [() async throws -> AppIntentEntityRecord] {
      let error = try #require(await #expect(throws: (any Error).self) { try await lookup() })
      let message = try #require(error as? any CustomLocalizedStringResourceConvertible)
      #expect(String(localized: message.localizedStringResource) == "That item is not available.")
      #expect(error.localizedDescription.contains("'t9'"), "\(error.localizedDescription)")
      #expect(error.localizedDescription.contains("setEntityCatalogAsync('trail'"), "\(error.localizedDescription)")
    }
  }

  @Test(arguments: [
    AppIntentValue.null,
    .int(2),
    .object(["title": "Lake Loop"]),
    .object(["id": 2]),
  ])
  func `explains a task result that names no entity`(result: AppIntentValue) async throws {
    try await store.setCatalog(kind: "trail", entities: [AppIntentEntityRecord(id: "t1", title: "Eagle Peak")])

    let error = try #require(
      await #expect(throws: (any Error).self) { try await store.entity(ofKind: "trail", from: result) }
    )
    let message = try #require(error as? any CustomLocalizedStringResourceConvertible)
    #expect(String(localized: message.localizedStringResource) == "That item is not available.")
    #expect(error.localizedDescription.contains("'trail'"), "\(error.localizedDescription)")
    #expect(error.localizedDescription.contains("'id'"), "\(error.localizedDescription)")
  }
}

/// Decodes from JavaScript, so it runs on the JavaScript actor, apart from the serialized store suite.
@Suite("AppIntentEntityRecord")
@JavaScriptActor
struct AppIntentEntityRecordTests {
  /// A non-optional `@Record` property without a default is required at the JavaScript boundary.
  @Test
  func `record requires an id and a title`() throws {
    let appContext = TestAppContext()
    let runtime = try appContext.runtime

    for source in ["({})", "({ id: 't1' })", "({ title: 'A' })"] {
      let object = try runtime.eval(source)
      #expect(throws: RecordPropertyRequiredException.self) {
        try AppIntentEntityRecord.decode(object, in: runtime)
      }
    }
    _ = try AppIntentEntityRecord.decode(runtime.eval("({ id: 't1', title: 'A' })"), in: runtime)
  }
}
