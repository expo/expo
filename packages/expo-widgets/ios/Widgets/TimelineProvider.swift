import WidgetKit

public struct WidgetsTimelineProvider: TimelineProvider {
  // WidgetKit re-archives every published entry after an interaction.
  private let timelineWindowSize = 3

  public func placeholder(in context: Context) -> WidgetsTimelineEntry {
    WidgetsTimelineEntry(date: Date(), name: name, props: WidgetsLayoutRegistry.initialProps(for: name), entryIndex: nil)
  }

  public func getSnapshot(
    in context: Context, completion: @escaping @Sendable (WidgetsTimelineEntry) -> Void
  ) {
    let groupIdentifier =
      Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String
    guard let groupIdentifier else {
      completion(WidgetsTimelineEntry(date: Date(), name: name, props: WidgetsLayoutRegistry.initialProps(for: name), entryIndex: nil))
      return
    }

    let entries = parseTimeline(identifier: groupIdentifier, name: name, family: context.family)
    completion(entries.first ?? WidgetsTimelineEntry(date: Date(), name: name, props: WidgetsLayoutRegistry.initialProps(for: name), entryIndex: nil))
  }

  public func getTimeline(
    in context: Context,
    completion: @escaping @Sendable (Timeline<WidgetsTimelineEntry>) -> Void
  ) {
    let groupIdentifier =
      Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String
    guard let groupIdentifier else {
      fatalError("Could not get the app group identifier from Info.plist")
    }

    let entries = parseTimeline(identifier: groupIdentifier, name: name, family: context.family)
    let now = Date()
    let startIndex = entries.lastIndex(where: { $0.date <= now }) ?? 0
    let endIndex = min(startIndex + timelineWindowSize, entries.count)
    let window = Array(entries[startIndex..<endIndex])
    let policy: TimelineReloadPolicy = endIndex < entries.count ? .atEnd : .never
    completion(Timeline(entries: window, policy: policy))
  }

  public typealias Entry = WidgetsTimelineEntry

  let name: String

  public init(name: String) {
    self.name = name
  }
}
