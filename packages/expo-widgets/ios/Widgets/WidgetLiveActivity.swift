import SwiftUI
import WidgetKit
import ExpoModulesCore
import ActivityKit

struct LiveActivityAttributes: ActivityAttributes {
  // The deep link URL passed to start(). Stored in the static attributes so it is
  // scoped to this activity and survives content updates, unlike ContentState.
  var url: String?
  // A JSON string of props that do not change while the activity runs. Only a push-to-start
  // payload sets it, because `start()` from the app sends all props in the content state.
  var props: String?

  public struct ContentState: Codable, Hashable {
    var name: String
    var props: String?
  }

  init(url: String? = nil) {
    self.url = url
  }

  /// The props from `attributes`, with the content-state props on top, key by key.
  func mergedProps(with stateProps: String?) -> [String: Any]? {
    let state = stateProps.flatMap(Self.jsonObject)
    guard let base = props.flatMap(Self.jsonObject) else {
      return state
    }
    return base.merging(state ?? [:]) { _, stateValue in stateValue }
  }

  private static func jsonObject(_ json: String) -> [String: Any]? {
    let object = try? JSONSerialization.jsonObject(with: Data(json.utf8))
    return object as? [String: Any]
  }
}

public struct WidgetLiveActivity: Widget {
  @Environment(\.self) var env
  
  let widgetContext: AppContext = AppContext()

  public init() {}

  public var body: some WidgetConfiguration {
    ActivityConfiguration(for: LiveActivityAttributes.self) { context in
      let nodes = getLiveActivityNodes(
        forName: context.state.name,
        props: context.attributes.mergedProps(with: context.state.props),
        environment: getLiveActivityEnvironment(for: env, in: context)
      )
      // Only apply widgetURL when the activity has one: a hierarchy with more than one
      // widgetURL modifier is undefined behavior, and layouts can set their own through
      // the widgetURL modifier from @expo/ui.
      let banner = LiveActivityBannerView(context: context, nodes: nodes)
      if let url = context.attributes.url.flatMap(URL.init(string:)) {
        banner.widgetURL(url)
      } else {
        banner
      }
    } dynamicIsland: { context in
      let nodes = getLiveActivityNodes(
        forName: context.state.name,
        props: context.attributes.mergedProps(with: context.state.props),
        environment: getLiveActivityEnvironment(for: env, in: context)
      )
      let island = DynamicIsland {
        DynamicIslandExpandedRegion(.center) {
          LiveActivitySectionView(context: context, nodes: nodes, sectionName: "expandedCenter")
        }
        DynamicIslandExpandedRegion(.leading) {
          LiveActivitySectionView(context: context, nodes: nodes, sectionName: "expandedLeading")
        }
        DynamicIslandExpandedRegion(.trailing) {
          LiveActivitySectionView(context: context, nodes: nodes, sectionName: "expandedTrailing")
        }
        DynamicIslandExpandedRegion(.bottom) {
          LiveActivitySectionView(context: context, nodes: nodes, sectionName: "expandedBottom")
        }
      } compactLeading: {
        LiveActivitySectionView(context: context, nodes: nodes, sectionName: "compactLeading")
      } compactTrailing: {
        LiveActivitySectionView(context: context, nodes: nodes, sectionName: "compactTrailing")
      } minimal: {
        LiveActivitySectionView(context: context, nodes: nodes, sectionName: "minimal")
      }
      // The compact and minimal presentations only open the `widgetURL` set on the
      // `DynamicIsland` itself, so a `widgetURL` modifier inside a section never applies.
      // Hoist one from a section's root node when the activity has no `url` of its own.
      if let url = context.attributes.url.flatMap(URL.init(string:)) ?? getDynamicIslandWidgetURL(from: nodes) {
        return island.widgetURL(url)
      }
      return island
    }
    .supplementalActivityFamiliesIfAvailable()
  }
}

private struct LiveActivitySectionView: View {
  let context: ActivityViewContext<LiveActivityAttributes>
  let nodes: [String: Any]
  let sectionName: String

  var body: some View {
    if let node = nodes[sectionName] as? [String: Any] {
      WidgetsDynamicView(name: context.activityID, kind: .liveActivity, node: node)
    } else {
      EmptyView()
    }
  }
}

private struct LiveActivityBannerView: View {
  var context: ActivityViewContext<LiveActivityAttributes>
  let nodes: [String: Any]

  var body: some View {
    if #available(iOS 18.0, *) {
      LiveActivityBanner(context: context, nodes: nodes)
    } else if let node = nodes["banner"] as? [String: Any] {
      WidgetsDynamicView(name: context.activityID, kind: .liveActivity, node: node)
    } else {
      EmptyView()
    }
  }
}

extension WidgetConfiguration {
  func supplementalActivityFamiliesIfAvailable() -> some WidgetConfiguration {
    if #available(iOS 18.0, iOSApplicationExtension 18.0, *) {
      return self.supplementalActivityFamilies([.small, .medium])
    } else {
      return self
    }
  }
}

private let dynamicIslandSectionNames = [
  "compactLeading",
  "compactTrailing",
  "minimal",
  "expandedLeading",
  "expandedTrailing",
  "expandedCenter",
  "expandedBottom"
]

/**
 * Returns the URL of the first `widgetURL` modifier set on the root node of a Dynamic Island section.
 */
private func getDynamicIslandWidgetURL(from nodes: [String: Any]) -> URL? {
  for sectionName in dynamicIslandSectionNames {
    guard let node = nodes[sectionName] as? [String: Any],
          let props = node["props"] as? [String: Any],
          let modifiers = props["modifiers"] as? [[String: Any]] else {
      continue
    }
    for modifier in modifiers where modifier["$type"] as? String == "widgetURL" {
      if let url = (modifier["url"] as? String).flatMap(URL.init(string:)) {
        return url
      }
    }
  }
  return nil
}
