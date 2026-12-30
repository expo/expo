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

private struct TabEntry: Identifiable {
  let id: ExpoSwiftUI.Child.ID
  let tab: NativeChild<TabComponent>
}

@available(iOS 18.0, macOS 15.0, tvOS 18.0, *)
private struct ObservedTab: SwiftUI.TabContent {
  @ObservedChild var tab: NativeChild<TabComponent>

  var body: some SwiftUI.TabContent<String> {
    let label = tab.props.label ?? ""
    let item = if let assetName = tab.props.assetName {
      SwiftUI.Tab(label, image: assetName, value: tab.props.value) { tab }
    } else {
      SwiftUI.Tab(label, systemImage: tab.props.systemImage ?? "", value: tab.props.value) { tab }
    }

    item
#if !os(tvOS)
      .badge(Self.badgeText(from: tab.props.base.modifiers))
#endif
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
    let tabs = children.compactMap { child in
      child.as(TabComponent.self).map { TabEntry(id: child.id, tab: $0) }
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
        ObservedTab(tab: entry.tab)
      }
    }
  }

  // MARK: - iOS < 18 fallback
  // SwiftUI's pre-18 TabView only supports index-based selection, so we
  // map string tab values to/from indices.

  @ViewBuilder
  private func legacyTabView(tabs: [TabEntry]) -> some View {
    SwiftUI.TabView(selection: indexBinding(tabs: tabs)) {
      ForEach(Array(tabs.enumerated()), id: \.element.id) { index, entry in
        entry.tab
          .tag(index)
      }
    }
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
