// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesCore
import SwiftUI

internal enum SearchFieldPlacementType: String, Enumerable {
  case automatic
  case toolbar
  case sidebar
  case navigationBarDrawer

  func toSearchFieldPlacement(displayMode: NavigationBarDrawerDisplayModeType) -> SearchFieldPlacement {
    switch self {
    case .automatic:
      return .automatic
    case .toolbar:
#if os(tvOS)
      return .automatic
#else
      return .toolbar
#endif
    case .sidebar:
#if os(tvOS)
      return .automatic
#else
      return .sidebar
#endif
    case .navigationBarDrawer:
#if os(iOS)
      return .navigationBarDrawer(displayMode: displayMode.toNavigationBarDrawerDisplayMode)
#else
      return .automatic
#endif
    }
  }
}

internal enum NavigationBarDrawerDisplayModeType: String, Enumerable {
  case automatic
  case always

#if os(iOS)
  var toNavigationBarDrawerDisplayMode: SearchFieldPlacement.NavigationBarDrawerDisplayMode {
    switch self {
    case .automatic:
      return .automatic
    case .always:
      return .always
    }
  }
#endif
}

internal struct SearchableModifier: EventDispatchingViewModifier, Record {
  @Field var text: ObservableState?
  @Field var placement: SearchFieldPlacementType = .automatic
  @Field var displayMode: NavigationBarDrawerDisplayModeType = .automatic
  @Field var prompt: String?
  var eventDispatcher: EventDispatcher?

  init() {}

  @ViewBuilder
  func body(content: Content) -> some View {
    if let text {
      SearchableWrapper(
        state: text,
        placement: placement,
        displayMode: displayMode,
        prompt: prompt,
        eventDispatcher: eventDispatcher
      ) {
        content
      }
    } else {
      content
    }
  }
}

private struct SearchableWrapper<C: View>: View {
  @ObservedObject var state: ObservableState
  let placement: SearchFieldPlacementType
  let displayMode: NavigationBarDrawerDisplayModeType
  let prompt: String?
  let eventDispatcher: EventDispatcher?
  @ViewBuilder let content: () -> C

  var body: some View {
    // The search field writes through the binding. Only report edits that come from the field,
    // so a value written from JavaScript does not bounce back as an event.
    let query = Binding<String>(
      get: { state.value as? String ?? "" },
      set: { newValue in
        guard newValue != state.value as? String else {
          return
        }
        state.value = newValue
        eventDispatcher?(["searchable": ["text": newValue]])
      }
    )
    let searchFieldPlacement = placement.toSearchFieldPlacement(displayMode: displayMode)
    if let prompt {
      content().searchable(text: query, placement: searchFieldPlacement, prompt: prompt)
    } else {
      content().searchable(text: query, placement: searchFieldPlacement)
    }
  }
}
