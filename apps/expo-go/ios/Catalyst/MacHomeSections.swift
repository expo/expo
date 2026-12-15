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
              .modifier(TopScrollEdgeEffectHidden())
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

/// Hides the effect that the system draws at the top of a scroll view under a bar. The preview is
/// below the title bar, and the system still fades the first lines of a section as if the title bar
/// covered them.
private struct TopScrollEdgeEffectHidden: ViewModifier {
  func body(content: Content) -> some View {
#if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      content.scrollEdgeEffectHidden(true, for: .top)
    } else {
      content
    }
#else
    content
#endif
  }
}
#endif
