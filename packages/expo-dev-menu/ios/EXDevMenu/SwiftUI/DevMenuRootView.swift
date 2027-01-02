// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI

enum DevMenuDestination: Hashable {
  case sourceMapExplorer
  case components
}

struct DevMenuRootView: View {
  static let coordinateSpace = "DevMenuRootView"

  @StateObject private var viewModel = DevMenuViewModel()
  @State private var navigationPath = NavigationPath()

  var body: some View {
    let mainView = VStack(spacing: 0) {
      HeaderView()
        .environmentObject(viewModel)

      ZStack {
        DevMenuMainView()
          .environmentObject(viewModel)

        #if !os(tvOS)
        if !viewModel.isOnboardingFinished {
          DevMenuOnboardingView(
            onFinish: viewModel.finishOnboarding,
            onContentBottomChange: { bottom in
              DevMenuManager.shared.setOnboardingContentHeight(bottom)
            }
          )
        }
        #endif
      }
    }
    .coordinateSpace(name: Self.coordinateSpace)
    .onChange(of: viewModel.isOnboardingFinished) { isFinished in
      if isFinished {
        DevMenuManager.shared.setOnboardingContentHeight(nil)
      }
    }

    NavigationStack(path: $navigationPath) {
      mainView
        #if !os(tvOS)
        .navigationDestination(for: DevMenuDestination.self) { destination in
          switch destination {
          case .sourceMapExplorer:
            SourceMapExplorerView()
          case .components:
            DevMenuComponentsView().environmentObject(viewModel)
          }
        }
        #endif
    }
    .onReceive(DevMenuManager.shared.menuWillShowPublisher) { _ in
      navigationPath = NavigationPath()
      viewModel.refresh()
    }
  }
}
