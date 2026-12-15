// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

/// Home in the preview of the Mac window: one section at a time, without a tab bar. The navigator
/// chooses the section. A section that was shown stays loaded, so it keeps its place as a tab does.
/// The account is a section too, and it starts again each time it shows.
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
          .opacity(isShown(tab) ? 1 : 0)
          .allowsHitTesting(isShown(tab))
          .accessibilityHidden(!isShown(tab))
        }
      }
      if window.showsAccount {
        MacAccountSection()
      }
    }
    .onAppear {
      loadedTabs.insert(window.homeTab)
    }
    .onChange(of: window.homeTab) { tab in
      loadedTabs.insert(tab)
    }
  }

  private func isShown(_ tab: HomeTab) -> Bool {
    return tab == window.homeTab && !window.showsAccount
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

/// The account in the preview: the accounts that are signed in, or the sign-in, and Delete Account
/// below them. The sign-in has text fields, so the account shows in the project's window, which
/// takes the keyboard. A pane cannot.
private struct MacAccountSection: View {
  @EnvironmentObject private var viewModel: HomeViewModel
  @ObservedObject private var window = MacWindowController.shared

  var body: some View {
    VStack(spacing: 0) {
      AccountSheet()
      if viewModel.isAuthenticated {
        // After the account is deleted, the section goes to Home, as Settings does on iOS.
        DeleteAccountSection(selectedTab: Binding(get: { window.homeTab }, set: { window.showHomeTab($0) }))
          .padding(16)
      }
    }
    .frame(maxWidth: ContentLayout.maxContentWidth)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color.expoSystemBackground)
  }
}

/// Hides the effect that the system draws at the top of a scroll view under a bar. The preview is
/// below the title bar, and the system still fades the first lines of a section as if the title bar
/// covered them.
struct TopScrollEdgeEffectHidden: ViewModifier {
  var isHidden = true

  func body(content: Content) -> some View {
#if compiler(>=6.2)
    if #available(iOS 26.0, *) {
      content.scrollEdgeEffectHidden(isHidden, for: .top)
    } else {
      content
    }
#else
    content
#endif
  }
}
#endif
