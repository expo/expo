// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

/// The inspector at the trailing edge of the Mac window. Its Developer tab has the tools of the
/// developer menu for the project in front, and its Settings tab has the settings of Expo Go. Its
/// head is under the title bar, which shows the tabs and the inspector toggle there. Home has no
/// Developer tab, so its head names Settings.
struct MacInspector: View {
  @ObservedObject private var window = MacWindowController.shared

  var body: some View {
    VStack(spacing: 0) {
      head
        .frame(height: window.titleBarHeight)
      Divider()
      ScrollView {
        content
          .frame(maxWidth: .infinity, alignment: .topLeading)
      }
    }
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
        .padding(.leading, InspectorMetrics.horizontalPadding)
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
        SettingsInspector(viewModel: homeViewModel)
      }
    }
  }
}

/// The developer menu of the project in front. The toolbar has Reload and the navigator has Home, so
/// the tab shows the project and its tools only.
private struct DeveloperInspector: View {
  @StateObject private var viewModel = DevMenuViewModel(manager: DevMenuManager.shared)

  var body: some View {
    VStack(spacing: 0) {
      project
      InspectorSection(title: "Tools") {
        // The explorer needs the keyboard, which the inspector cannot take, so it opens in a sheet.
        InspectorButtonRow(title: "Source Code Explorer…", symbol: "map") {
          MacWindowController.shared.showSourceCodeExplorer()
        }
        if viewModel.showPerformanceMonitor {
          InspectorButtonRow(
            title: "Toggle Performance Monitor",
            symbol: "speedometer",
            action: viewModel.togglePerformanceMonitor
          )
          .disabled(!(viewModel.devSettings?.isPerfMonitorAvailable ?? true))
        }
        if viewModel.showElementInspector {
          InspectorButtonRow(
            title: "Toggle Element Inspector",
            symbol: "viewfinder",
            action: viewModel.toggleElementInspector
          )
          .disabled(!(viewModel.devSettings?.isElementInspectorAvailable ?? true))
        }
        if viewModel.devSettings?.isJSInspectorAvailable == true {
          InspectorButtonRow(
            title: "Open DevTools",
            symbol: "chevron.left.forwardslash.chevron.right",
            action: viewModel.openJSInspector
          )
        }
        if viewModel.showFastRefresh {
          InspectorToggleRow(
            title: "Fast Refresh",
            symbol: "bolt",
            isOn: viewModel.devSettings?.isHotLoadingEnabled ?? false,
            action: viewModel.toggleFastRefresh
          )
          .disabled(!(viewModel.devSettings?.isHotLoadingAvailable ?? true))
        }
        if viewModel.showDebuggingTip && viewModel.appInfo?.engine == "Hermes" {
          InspectorNote(text: "Debugging not working? Try manually reloading first.")
        }
      }
      if viewModel.showHostUrl, let hostUrl = viewModel.appInfo?.hostUrl {
        InspectorSection(title: "Host") {
          InspectorValueRow(label: "URL", value: hostUrl)
          InspectorButtonRow(title: viewModel.hostUrlCopiedMessage ?? "Copy URL", symbol: "doc.on.doc") {
            viewModel.copyToClipboard(hostUrl)
          }
        }
      }
      if viewModel.showSystemSection {
        InspectorSection(title: "System") {
          InspectorValueRow(label: "Version", value: viewModel.appInfo?.appVersion ?? "Unknown")
          if let runtimeVersion = viewModel.appInfo?.runtimeVersion {
            InspectorValueRow(label: "Runtime Version", value: runtimeVersion)
          } else if let sdkVersion = viewModel.appInfo?.sdkVersion {
            InspectorValueRow(label: "SDK Version", value: sdkVersion)
          }
          InspectorButtonRow(
            title: viewModel.clipboardMessage ?? "Copy System Info",
            symbol: "doc.on.doc",
            action: viewModel.copyAppInfo
          )
          .disabled(viewModel.clipboardMessage != nil)
        }
      }
    }
  }

  private var project: some View {
    HStack(spacing: CGFloat(10).macPoints) {
      RecentlyOpenedIconView(iconUrl: viewModel.appInfo?.appIcon, size: CGFloat(32).macPoints)
      VStack(alignment: .leading, spacing: CGFloat(1).macPoints) {
        Text(viewModel.appInfo?.appName ?? "")
          .font(.macHeadline)
          .lineLimit(1)
        if let sdkVersion = viewModel.appInfo?.sdkVersion {
          Text("SDK \(sdkVersion)")
            .font(.macSubheadline)
            .foregroundColor(.secondary)
        }
      }
      Spacer(minLength: 0)
    }
    .padding(.horizontal, InspectorMetrics.horizontalPadding)
    .padding(.vertical, CGFloat(12).macPoints)
    .overlay(alignment: .bottom) {
      Divider()
        .padding(.leading, InspectorMetrics.horizontalPadding)
    }
  }
}

/// The settings of Expo Go. The Mac has no gestures for the developer menu and no tracking prompt.
private struct SettingsInspector: View {
  @ObservedObject var viewModel: HomeViewModel
  @ObservedObject private var window = MacWindowController.shared

  var body: some View {
    VStack(spacing: 0) {
      InspectorSection(title: "Appearance") {
        InspectorControlRow(label: "Theme") {
          Picker("Theme", selection: Binding(get: { viewModel.selectedTheme }, set: { viewModel.updateTheme($0) })) {
            Text("Automatic").tag(0)
            Text("Light").tag(1)
            Text("Dark").tag(2)
          }
          .pickerStyle(.segmented)
          .labelsHidden()
          .controlSize(.small)
          .fixedSize()
        }
        InspectorNote(text: "Automatic follows the appearance of your Mac.")
      }
      AppInfoInspectorSection()
      if viewModel.isAuthenticated {
        DeleteAccountSection(selectedTab: $window.homeTab)
          .environmentObject(viewModel)
          .padding(InspectorMetrics.horizontalPadding)
      }
    }
  }
}

/// The versions of Expo Go.
struct AppInfoInspectorSection: View {
  @State private var isCopied = false

  var body: some View {
    InspectorSection(title: "Expo Go") {
      InspectorValueRow(label: "Client Version", value: BuildInfo.clientVersion)
      InspectorValueRow(label: "Supported SDK", value: getSupportedSDKVersion())
      if let expiresIn = BuildInfo.expiresIn {
        InspectorValueRow(label: "Expires In", value: expiresIn)
      }
      InspectorButtonRow(title: isCopied ? "Copied" : "Copy Build Info", symbol: isCopied ? "checkmark" : "doc.on.doc") {
        BuildInfo.copyToClipboard()
        isCopied = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
          isCopied = false
        }
      }
    }
  }
}
#endif
