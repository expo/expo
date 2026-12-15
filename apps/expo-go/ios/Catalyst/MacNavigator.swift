// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

extension HomeTab {
  /// The sections of Home in the navigator. ⌘1 to ⌘3 follow this order.
  static let navigatorOrder: [HomeTab] = [.home, .learn, .diagnostics]

  fileprivate var navigatorImage: String {
    switch self {
    case .home: return "house"
    case .learn: return "book"
    case .diagnostics: return "waveform.path.ecg"
    case .settings: return "gearshape"
    }
  }
}

/// The navigator at the leading edge of the Mac window: the sections of Home, the open folder, the
/// projects opened recently, and the account at the bottom. Its head is under the title bar, which
/// shows the traffic lights, the navigator toggle and the "+" menu there.
struct MacNavigator: View {
  @ObservedObject private var window = MacWindowController.shared
  @ObservedObject private var folders = LocalProjectController.shared

  var body: some View {
    VStack(spacing: 0) {
      ScrollView {
        VStack(alignment: .leading, spacing: 2) {
          ForEach(HomeTab.navigatorOrder, id: \.self) { tab in
            NavigatorRow(isSelected: !window.isProjectInFront && window.homeTab == tab) {
              window.showHomeTab(tab)
            } label: { isSelected in
              Label {
                Text(tab.title)
              } icon: {
                Image(systemName: tab.navigatorImage)
                  .foregroundColor(isSelected ? .white : .accentColor)
              }
            }
          }
          if let folder = folders.folder {
            NavigatorHeader(title: "Folder")
            FolderRow(folder: folder, folders: folders)
          }
          if let homeViewModel = window.homeViewModel {
            RecentlyOpenedRows(viewModel: homeViewModel, openFolderPath: folders.folder?.path)
          }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
      }
      Divider()
      if let homeViewModel = window.homeViewModel {
        AccountRow(viewModel: homeViewModel)
          .padding(.horizontal, 12)
          .padding(.vertical, 8)
      }
    }
    .padding(.top, window.titleBarHeight)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    .background(Color.expoSecondarySystemBackground.opacity(0.5))
    .background(Color.expoSystemBackground)
    .overlay(alignment: .trailing) {
      PaneEdge()
    }
    .ignoresSafeArea()
  }
}

/// The line between a side pane and the centre column.
struct PaneEdge: View {
  var body: some View {
    Rectangle()
      .fill(Color(uiColor: .separator))
      .frame(width: 1)
  }
}

private struct NavigatorHeader: View {
  let title: String

  var body: some View {
    Text(title)
      .font(.macSectionHeader)
      .foregroundColor(.secondary)
      .padding(.horizontal, 10)
      .padding(.top, 18)
      .padding(.bottom, 4)
  }
}

/// A row that fills the width of the navigator. The selected row has the accent colour, and the row
/// under the pointer has a highlight.
private struct NavigatorRow<RowLabel: View>: View {
  let isSelected: Bool
  let action: () -> Void
  @ViewBuilder let label: (_ isSelected: Bool) -> RowLabel
  @State private var isHovered = false
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    Button(action: action) {
      label(isSelected)
        .font(.macBody)
        .foregroundColor(isSelected ? .white : .primary)
        .lineLimit(1)
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(background, in: RoundedRectangle(cornerRadius: BorderRadius.medium))
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .onHover { isHovered = $0 }
  }

  private var background: Color {
    if isSelected {
      return .accentColor
    }
    return isHovered && isEnabled ? Color.primary.opacity(0.07) : .clear
  }
}

private struct FolderRow: View {
  let folder: URL
  @ObservedObject var folders: LocalProjectController

  var body: some View {
    NavigatorRow(isSelected: folders.isFolderProjectInFront) {
      // The project of the folder is in front already when the row is selected.
      if !folders.isFolderProjectInFront {
        folders.open(folder)
      }
    } label: { isSelected in
      HStack(spacing: 8) {
        Label {
          VStack(alignment: .leading, spacing: 1) {
            Text(folder.lastPathComponent)
              .fontWeight(.semibold)
            Text((folder.path as NSString).abbreviatingWithTildeInPath)
              .font(.macSubheadline)
              .foregroundColor(isSelected ? .white.opacity(0.85) : .secondary)
              .truncationMode(.middle)
          }
        } icon: {
          Image(systemName: "folder")
            .foregroundColor(isSelected ? .white : .accentColor)
        }
        Spacer(minLength: 0)
        if folders.state.isBusy {
          ProgressView()
            .controlSize(.small)
        } else if folders.state.isRunning {
          Circle()
            .fill(Color.green)
            .frame(width: 8, height: 8)
            .overlay(Circle().stroke(Color.white, lineWidth: isSelected ? 1.5 : 0))
        }
      }
    }
    .help(folders.stateDescription)
  }
}

/// The projects of Recently Opened in Home. The open folder has its own row above, so its entry does
/// not show here.
private struct RecentlyOpenedRows: View {
  @ObservedObject var viewModel: HomeViewModel
  let openFolderPath: String?

  var body: some View {
    let apps = viewModel.recentlyOpenedApps.filter { $0.folderPath == nil || $0.folderPath != openFolderPath }
    if !apps.isEmpty {
      NavigatorHeader(title: "Recently Opened")
      ForEach(apps) { app in
        NavigatorRow(isSelected: false) {
          if !viewModel.openFolder(of: app) {
            viewModel.openApp(url: app.url)
          }
        } label: { _ in
          HStack(spacing: 10) {
            RecentlyOpenedIconView(iconUrl: app.iconUrl, size: 20)
            Text(app.name)
          }
        }
        .disabled(viewModel.isLoadingApp)
      }
    }
  }
}

private struct AccountRow: View {
  @ObservedObject var viewModel: HomeViewModel
  @ObservedObject private var window = MacWindowController.shared

  var body: some View {
    NavigatorRow(isSelected: false) {
      window.showAccount()
    } label: { _ in
      HStack(spacing: 10) {
        if viewModel.isLoggedIn, let account = viewModel.selectedAccount {
          AvatarView(account: account, size: 24)
        } else {
          Image(systemName: "person.crop.circle")
            .font(.title3)
            .foregroundColor(.secondary)
            .frame(width: 24, height: 24)
        }
        Text("Account")
      }
    }
  }
}
#endif
