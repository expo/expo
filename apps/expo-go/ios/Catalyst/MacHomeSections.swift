// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

/// Home in the preview of the Mac window: one section at a time, without a tab bar. The navigator
/// chooses the section. A section that was shown stays loaded, so it keeps its place as a tab does.
struct MacHomeSections: View {
  @ObservedObject private var window = MacWindowController.shared
  @State private var loadedTabs: Set<HomeTab> = []

  var body: some View {
    ZStack {
      ForEach(HomeTab.navigatorOrder, id: \.self) { tab in
        if tab == window.homeTab || loadedTabs.contains(tab) {
          NavigationView {
            section(tab)
              // The toolbar of the Mac window has the title of the section and the "+" menu.
              .navigationBarHidden(true)
          }
          .navigationViewStyle(.stack)
          .opacity(tab == window.homeTab ? 1 : 0)
          .allowsHitTesting(tab == window.homeTab)
          .accessibilityHidden(tab != window.homeTab)
        }
      }
    }
    .onAppear {
      loadedTabs.insert(window.homeTab)
    }
    .onChange(of: window.homeTab) { tab in
      loadedTabs.insert(tab)
    }
  }

  @ViewBuilder
  private func section(_ tab: HomeTab) -> some View {
    switch tab {
    case .home: HomeTabView()
    case .learn: LearnTabView()
    case .diagnostics: DiagnosticsTabView()
    // Settings is a tab of the inspector.
    case .settings: EmptyView()
    }
  }
}
#endif
