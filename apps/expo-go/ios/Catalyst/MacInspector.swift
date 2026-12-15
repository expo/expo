// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

/// The inspector at the trailing edge of the Mac window. Its Developer tab is the developer menu of
/// the project in front, and its Settings tab is Settings of Home. Its head is under the title bar,
/// which shows the tabs and the inspector toggle there. Home has no Developer tab, so its head
/// names Settings.
struct MacInspector: View {
  @ObservedObject private var window = MacWindowController.shared

  var body: some View {
    VStack(spacing: 0) {
      head
        .frame(height: window.titleBarHeight)
      Divider()
      content
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
    // The inspector is as wide as a phone, whatever the width of the Mac window.
    .environment(\.horizontalSizeClass, .compact)
    .background(Color.expoSystemBackground)
    .overlay(alignment: .leading) {
      PaneEdge()
    }
    .ignoresSafeArea()
  }

  @ViewBuilder
  private var head: some View {
    if window.isProjectInFront {
      Color.clear
    } else {
      Text(MacWindowController.InspectorTab.settings.title)
        .font(.macHeadline)
        .padding(.leading, 20)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  @ViewBuilder
  private var content: some View {
    switch window.visibleInspectorTab {
    case .developer:
      DeveloperInspector()
    case .settings:
      if let homeViewModel = window.homeViewModel {
        SettingsTabView(selectedTab: $window.homeTab)
          .environmentObject(homeViewModel)
      }
    }
  }
}

/// The developer menu of the project in front. The toolbar has Reload and the navigator has Home, so
/// the menu shows its tools and the project only.
private struct DeveloperInspector: View {
  @StateObject private var viewModel = DevMenuViewModel(manager: DevMenuManager.shared)

  var body: some View {
    VStack(spacing: 0) {
      HeaderView()
      DevMenuMainView()
    }
    .environmentObject(viewModel)
  }
}
#endif
