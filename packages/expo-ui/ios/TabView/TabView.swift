// Copyright 2025-present 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore

@ViewProps(extending: ExpoUIViewProps.self)
public struct TabViewProps {
  var selection: String?
  var defaultSelection: String?
  var onSelectionChange: (TabViewSelectionChangeEvent) -> Void
}

@Record
struct TabViewSelectionChangeEvent {
  var selection: String = ""
}

private struct TabEntryID: Hashable {
  let childID: ExpoSwiftUI.Child.ID
  let position: Int?
}

private struct TabEntry: Identifiable {
  let childID: ExpoSwiftUI.Child.ID
  let position: Int?
  let tab: NativeChild<TabComponent>

  var id: TabEntryID {
    TabEntryID(childID: childID, position: position)
  }
}

private struct TabLabelID: Hashable {
  let position: Int?
  let label: String?
  let systemImage: String?
  let assetName: String?
}

@available(iOS 18.0, macOS 15.0, tvOS 18.0, *)
private struct ObservedTab: SwiftUI.TabContent {
  let childID: ExpoSwiftUI.Child.ID
  let position: Int?
  @ObservedChild var tab: NativeChild<TabComponent>

  var body: some SwiftUI.TabContent<String> {
    let labelID = TabLabelID(
      position: position,
      label: tab.props.label,
      systemImage: tab.props.systemImage,
      assetName: tab.props.assetName
    )

    // Key content by childID so slot reuse on reorder never leaks SwiftUI state across tabs,
    // and key the explicit label by TabLabelID so tab bar icons refresh when order or icon props change.
    SwiftUI.Tab(value: tab.props.value) {
      tab.id(childID)
    } label: {
      tabLabel
        .id(labelID)
    }
#if !os(tvOS)
    .badge(Self.badgeText(from: tab.props.base.modifiers))
#endif
  }

  @ViewBuilder
  private var tabLabel: some View {
    let label = tab.props.label ?? ""
    if let assetName = tab.props.assetName {
      Label(label, image: assetName)
    } else if let systemImage = tab.props.systemImage, !systemImage.isEmpty {
      Label(label, systemImage: systemImage)
    } else {
      Text(label)
    }
  }

  private static func badgeText(from modifiers: ModifierList?) -> Text? {
    guard let modifiers else {
      return nil
    }
    for modifier in modifiers.modifiers {
      if case .modifier(let badge as Badge) = modifier {
        return badge.value.map(Text.init)
      }
    }
    return nil
  }
}

@ExpoView<TabViewProps>("TabView")
public struct TabViewComponent: View {
  @State private var internalSelection: String?

  public var body: some View {
    let isPageStyle = Self.isPageStyle(from: props.base.modifiers)
    // Include the tab's index in ForEach identity for tab-bar styles so reordering updates
    // fixed tab-bar slots in place instead of reordering UIKitTabBarController controllers
    // (which leaves stale/duplicated SF Symbol icons on iOS 27.2). Page style keeps pure
    // child identity so page state survives prepends and removals.
    let tabs = children.compactMap { child in
      child.as(TabComponent.self).map { (childID: child.id, tab: $0) }
    }
    .enumerated()
    .map { index, item in
      TabEntry(
        childID: item.childID,
        position: isPageStyle ? nil : index,
        tab: item.tab
      )
    }

    // No default tabViewStyle: the innermost modifier wins, so a default
    // here would shadow the user's. Callers must supply one explicitly.
    Group {
      if #available(iOS 18.0, macOS 15.0, tvOS 18.0, *) {
        valueBasedTabView(tabs)
      } else {
        legacyTabView(tabs: tabs)
      }
    }
    .applyExpoUIViewProps(props.base, appContext: appContext)
  }

  // MARK: - iOS 18+: value-based Tab(value:) API

  @available(iOS 18.0, macOS 15.0, tvOS 18.0, *)
  @ViewBuilder
  private func valueBasedTabView(_ tabs: [TabEntry]) -> some View {
    SwiftUI.TabView(selection: stringBinding(tabs: tabs)) {
      ForEach(tabs) { entry in
        ObservedTab(childID: entry.childID, position: entry.position, tab: entry.tab)
      }
    }
  }

  // MARK: - iOS < 18 fallback
  // SwiftUI's pre-18 TabView only supports index-based selection, so we
  // map string tab values to/from indices.

  @ViewBuilder
  private func legacyTabView(tabs: [TabEntry]) -> some View {
    SwiftUI.TabView(selection: indexBinding(tabs: tabs)) {
      ForEach(Array(tabs.enumerated()), id: \.element.childID) { index, entry in
        entry.tab
          .tag(index)
      }
    }
  }

  private static func isPageStyle(from modifiers: ModifierList?) -> Bool {
#if os(macOS)
    return false
#else
    guard let modifiers else {
      return false
    }
    for modifier in modifiers.modifiers {
      if case .modifier(let style as TabViewStyleModifier) = modifier {
        return (style.type ?? .page) == .page
      }
    }
    return false
#endif
  }

  private func uncontrolledSelection(tabs: [TabEntry]) -> String {
    internalSelection ?? props.defaultSelection ?? tabs.first?.tab.props.value ?? ""
  }

  // Selection from JS is a Tab value (string): resolve it to an index for
  // the getter, and map back to the value for the event.
  private func indexBinding(tabs: [TabEntry]) -> Binding<Int> {
    if let selection = props.selection {
      return Binding(
        get: {
          tabs.firstIndex(where: { $0.tab.props.value == selection }) ?? 0
        },
        set: { newValue in
          let current = tabs.firstIndex(where: { $0.tab.props.value == selection })
          if current != newValue, tabs.indices.contains(newValue) {
            props.onSelectionChange(TabViewSelectionChangeEvent(selection: tabs[newValue].tab.props.value))
          }
        }
      )
    }
    return Binding(
      get: {
        let current = uncontrolledSelection(tabs: tabs)
        return tabs.firstIndex(where: { $0.tab.props.value == current }) ?? 0
      },
      set: { newValue in
        guard tabs.indices.contains(newValue) else { return }
        let nextValue = tabs[newValue].tab.props.value
        guard uncontrolledSelection(tabs: tabs) != nextValue else { return }
        internalSelection = nextValue
        props.onSelectionChange(TabViewSelectionChangeEvent(selection: nextValue))
      }
    )
  }

  // MARK: - Value-based binding (iOS 18+)

  private func stringBinding(tabs: [TabEntry]) -> Binding<String> {
    if let selection = props.selection {
      return Binding(
        get: { selection },
        set: { newValue in
          if selection != newValue {
            props.onSelectionChange(TabViewSelectionChangeEvent(selection: newValue))
          }
        }
      )
    }
    return Binding(
      get: { uncontrolledSelection(tabs: tabs) },
      set: { newValue in
        guard uncontrolledSelection(tabs: tabs) != newValue else { return }
        internalSelection = newValue
        props.onSelectionChange(TabViewSelectionChangeEvent(selection: newValue))
      }
    )
  }
}
