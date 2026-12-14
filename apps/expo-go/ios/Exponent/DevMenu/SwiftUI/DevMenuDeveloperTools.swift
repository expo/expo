// Copyright 2015-present 650 Industries. All rights reserved.

import SwiftUI

// swiftlint:disable closure_body_length

struct DevMenuDeveloperTools: View {
  @EnvironmentObject var viewModel: DevMenuViewModel

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("TOOLS")
        .font(.caption)
        .foregroundColor(.primary.opacity(0.6))

      VStack(spacing: 0) {
#if targetEnvironment(macCatalyst)
        // The explorer needs the keyboard, which the inspector cannot take, so it opens in a sheet.
        Button {
          MacWindowController.shared.showSourceCodeExplorer()
        } label: {
          sourceCodeExplorerRow
        }
        .buttonStyle(.plain)
#else
        NavigationLink(destination: SourceMapExplorerView()) {
          sourceCodeExplorerRow
        }
        .buttonStyle(.plain)
#endif

        if viewModel.showPerformanceMonitor {
          Divider()

          DevMenuActionButton(
            title: "Toggle performance monitor",
            icon: "speedometer",
            action: viewModel.togglePerformanceMonitor,
            disabled: !(viewModel.devSettings?.isPerfMonitorAvailable ?? true)
          )
        }

        if viewModel.showElementInspector {
          Divider()

          DevMenuActionButton(
            title: "Toggle element inspector",
            icon: "viewfinder",
            action: viewModel.toggleElementInspector,
            disabled: !(viewModel.devSettings?.isElementInspectorAvailable ?? true)
          )
        }

        if viewModel.devSettings?.isJSInspectorAvailable == true {
          Divider()

          DevMenuActionButton(
            title: "Open DevTools",
            icon: "chevron.left.forwardslash.chevron.right",
            action: viewModel.openJSInspector
          )
        }

        if viewModel.showFastRefresh {
          Divider()

          DevMenuToggleButton(
            title: "Fast refresh",
            icon: "figure.run",
            isEnabled: viewModel.devSettings?.isHotLoadingEnabled ?? false,
            action: viewModel.toggleFastRefresh,
            disabled: !(viewModel.devSettings?.isHotLoadingAvailable ?? true)
          )
        }

#if !targetEnvironment(macCatalyst)
        Divider()

        DevMenuToggleButton(
          title: "Tools button",
          icon: "hand.tap",
          isEnabled: viewModel.showFloatingActionButton,
          action: viewModel.toggleFloatingActionButton
        )
#endif
      }
      .background(Color.expoSecondarySystemBackground, in: RoundedRectangle(cornerRadius: 18))
    }
  }

  private var sourceCodeExplorerRow: some View {
    HStack {
      Image(systemName: "map")
        .frame(width: 24, height: 24)
        .foregroundColor(.primary)
        .opacity(0.6)

      Text("Source code explorer")
        .foregroundColor(.primary)

      Spacer()

      Image(systemName: "chevron.right")
        .font(.caption)
        .foregroundColor(.secondary)
    }
    .padding()
    .background(Color.expoSecondarySystemBackground)
  }
}

// swiftlint:enable closure_body_length
