import AppIntents
import CoreSpotlight
internal import ExpoAppIntents

#if canImport(AppIntents, _version: 301.2) // iOS 27.3 SDK
/// A memory from the catalog that JavaScript publishes with `setEntityCatalogAsync('memory', memories)`.
/// The record's title is the memory's title, and its subtitle is the memory's text.
///
/// The setup module registers this entity with `registerIndexed`, so each published catalog is also
/// indexed in Spotlight. Siri finds memories in that index, so the example needs no search tool. Siri
/// reads the property descriptions to understand the values; the Siri metadata analyzer reports a
/// property without one.
@available(iOS 27.3, macOS 27.3, *)
struct MemoryEntity: IndexedEntity, AppIntentEntityRecordConvertible {
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Memory"
  static let defaultQuery = MemoryEntityQuery()

  var id: String

  @Property(
    title: "Title",
    description: "A short name for the memory, such as \"Ingrid's birthday\" or \"Parking spot\".",
    indexingKey: \.title
  )
  var title: String

  @Property(
    title: "Text",
    description: "The fact the person asked the app to remember, in the person's own words.",
    indexingKey: \.textContent
  )
  var text: String

  init(record: AppIntentEntityRecord) {
    id = record.id
    title = record.title
    text = record.subtitle ?? ""
  }

  var displayRepresentation: DisplayRepresentation {
    return DisplayRepresentation(title: "\(title)")
  }
}
#endif
