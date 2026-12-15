// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import SwiftUI

extension HomeTab {
  /// The sections of Home in the navigator. ⌘1 to ⌘3 follow this order.
  static let navigatorOrder: [HomeTab] = [.home, .learn, .diagnostics]

  fileprivate var navigatorImage: String {
    switch self {
    case .home: return "house.fill"
    case .learn: return "book.fill"
    case .diagnostics: return "waveform.path.ecg"
    case .settings: return "gearshape.fill"
    }
  }

  fileprivate var navigatorColor: Color {
    switch self {
    case .home: return .blue
    case .learn: return .orange
    case .diagnostics: return .green
    case .settings: return .gray
    }
  }
}

/// The navigator at the leading edge of the Mac window: the sections of Home, the open folder, the
/// dev servers found on the network, the projects opened recently, and the Account section at the
/// bottom.
/// Its head is under the title bar, which shows the traffic lights, the navigator toggle and the "+"
/// menu there.
///
/// The navigator has no search field: its window never takes the keyboard.
struct MacNavigator: View {
  @ObservedObject private var window = MacWindowController.shared
  @ObservedObject private var folders = LocalProjectController.shared

  var body: some View {
    VStack(spacing: 0) {
      ScrollView {
        VStack(alignment: .leading, spacing: NavigatorMetrics.rowSpacing) {
          ForEach(HomeTab.navigatorOrder, id: \.self) { tab in
            NavigatorRow(title: tab.title, isSelected: isSelected(tab)) {
              window.showHomeTab(tab)
            } icon: {
              NavigatorSymbol(name: tab.navigatorImage, color: tab.navigatorColor)
            }
          }
          if let folder = folders.folder {
            NavigatorHeader(title: "Folder")
            FolderRow(folder: folder, folders: folders, window: window)
          }
          if let homeViewModel = window.homeViewModel {
            DevServerRows(viewModel: homeViewModel, folders: folders)
            RecentlyOpenedRows(viewModel: homeViewModel, openFolderPath: folders.folder?.path)
          }
        }
        .padding(.horizontal, NavigatorMetrics.horizontalPadding)
        .padding(.vertical, CGFloat(6).macPoints)
      }
      Divider()
      if let homeViewModel = window.homeViewModel {
        AccountRow(viewModel: homeViewModel)
          .padding(.horizontal, NavigatorMetrics.horizontalPadding)
          .padding(.vertical, CGFloat(6).macPoints)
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

private extension MacNavigator {
  func isSelected(_ tab: HomeTab) -> Bool {
    return !window.isProjectInFront && !window.showsAccount && window.homeTab == tab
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

private enum NavigatorMetrics {
  static let horizontalPadding = CGFloat(10).macPoints
  static let rowSpacing = CGFloat(1).macPoints
  static let iconSize = CGFloat(24).macPoints
  static let iconCornerRadius = CGFloat(6).macPoints
  static let dotSize = CGFloat(7).macPoints
}

private struct NavigatorHeader: View {
  let title: String

  var body: some View {
    Text(title)
      .font(.macSectionHeader)
      .foregroundColor(.secondary)
      .padding(.horizontal, CGFloat(8).macPoints)
      .padding(.top, CGFloat(14).macPoints)
      .padding(.bottom, CGFloat(4).macPoints)
  }
}

/// A row that fills the width of the navigator: an icon, a title with a second line below it, and a
/// detail at the trailing edge. The selected row has the accent colour, and the row under the
/// pointer has a highlight.
private struct NavigatorRow<Icon: View, Detail: View>: View {
  let title: String
  var subtitle: String?
  let isSelected: Bool
  let action: () -> Void
  @ViewBuilder let icon: Icon
  @ViewBuilder let detail: Detail
  @State private var isHovered = false
  @Environment(\.isEnabled) private var isEnabled

  var body: some View {
    Button(action: action) {
      HStack(spacing: CGFloat(8).macPoints) {
        icon
        VStack(alignment: .leading, spacing: CGFloat(1).macPoints) {
          Text(title)
            .font(subtitle == nil ? .macBody : .mac(13, weight: .medium))
            .foregroundColor(isSelected ? .white : .primary)
          if let subtitle {
            Text(subtitle)
              .font(.macSubheadline)
              .foregroundColor(isSelected ? .white.opacity(0.85) : .secondary)
              .truncationMode(.middle)
          }
        }
        Spacer(minLength: CGFloat(4).macPoints)
        detail
          .font(.macSubheadline)
          .foregroundColor(isSelected ? .white.opacity(0.85) : .secondary)
      }
      .lineLimit(1)
      .padding(.horizontal, CGFloat(8).macPoints)
      .padding(.vertical, CGFloat(4).macPoints)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(background, in: RoundedRectangle(cornerRadius: CGFloat(8).macPoints))
      .contentShape(Rectangle())
      .opacity(isEnabled ? 1 : 0.5)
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

extension NavigatorRow where Detail == EmptyView {
  init(
    title: String,
    subtitle: String? = nil,
    isSelected: Bool,
    action: @escaping () -> Void,
    @ViewBuilder icon: () -> Icon
  ) {
    self.init(title: title, subtitle: subtitle, isSelected: isSelected, action: action, icon: icon) {
      EmptyView()
    }
  }
}

/// A symbol in a rounded square, as the icon of a row.
private struct NavigatorSymbol: View {
  let name: String
  let color: Color

  var body: some View {
    RoundedRectangle(cornerRadius: NavigatorMetrics.iconCornerRadius)
      .fill(color.gradient)
      .frame(width: NavigatorMetrics.iconSize, height: NavigatorMetrics.iconSize)
      .overlay {
        Image(systemName: name)
          .font(.mac(12, weight: .semibold))
          .foregroundColor(.white)
      }
  }
}

/// The dot that tells the state of a dev server. On the selected row it has a ring, so that it
/// shows on the accent colour.
private struct StateDot: View {
  let color: Color
  let isSelected: Bool

  var body: some View {
    Circle()
      .fill(color)
      .frame(width: NavigatorMetrics.dotSize, height: NavigatorMetrics.dotSize)
      .overlay(Circle().stroke(Color.white, lineWidth: isSelected ? 1.5 : 0))
  }
}

private struct FolderRow: View {
  let folder: URL
  @ObservedObject var folders: LocalProjectController
  @ObservedObject var window: MacWindowController

  var body: some View {
    let isSelected = folders.isFolderProjectInFront
    NavigatorRow(
      title: folder.lastPathComponent,
      subtitle: (folder.path as NSString).abbreviatingWithTildeInPath,
      isSelected: isSelected
    ) {
      // The project of the folder is in front already when the row is selected.
      if !isSelected {
        folders.open(folder)
      }
    } icon: {
      NavigatorSymbol(name: "folder.fill", color: .blue)
    } detail: {
      HStack(spacing: CGFloat(6).macPoints) {
        if isSelected, let sdkTitle = MacWindowLayout.sdkTitle(window.projectSDKVersion) {
          Text(sdkTitle)
        }
        if folders.state.isBusy {
          ProgressView()
            .controlSize(.small)
        } else if folders.state.isRunning {
          StateDot(color: .green, isSelected: isSelected)
        }
      }
    }
    .help(folders.stateDescription)
  }
}

/// The dev servers that Home found on the network. The server of the open folder has its own row
/// above, so it does not show here. Home looks for servers while it is in front.
private struct DevServerRows: View {
  @ObservedObject var viewModel: HomeViewModel
  @ObservedObject var folders: LocalProjectController

  var body: some View {
    let servers = viewModel.developmentServers.filter { folders.folderPath(servingURL: $0.url) == nil }
    if !servers.isEmpty {
      NavigatorHeader(title: "Development Servers")
      ForEach(servers) { server in
        NavigatorRow(title: server.description, subtitle: server.url.hostAndPort, isSelected: false) {
          // The same steps as a click on the server in Home.
          let url = URL(string: server.url).map(toExpURLString) ?? server.url
          viewModel.addToRecentlyOpened(url: url, name: server.description, iconUrl: server.iconUrl)
          viewModel.openApp(url: url)
        } icon: {
          RecentlyOpenedIconView(iconUrl: server.iconUrl, size: NavigatorMetrics.iconSize)
        } detail: {
          StateDot(color: server.isRunning ? .green : .gray, isSelected: false)
        }
        .disabled(viewModel.isLoadingApp)
        .help(server.url)
      }
    }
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
        NavigatorRow(
          title: app.name,
          subtitle: app.folderPath.map { ($0 as NSString).abbreviatingWithTildeInPath } ?? app.url.hostAndPort,
          isSelected: false
        ) {
          if !viewModel.openFolder(of: app) {
            viewModel.openApp(url: app.url)
          }
        } icon: {
          RecentlyOpenedIconView(iconUrl: app.iconUrl, size: NavigatorMetrics.iconSize)
        }
        .disabled(viewModel.isLoadingApp)
        .help(app.folderPath ?? app.url)
      }
    }
  }
}

private struct AccountRow: View {
  @ObservedObject var viewModel: HomeViewModel
  @ObservedObject private var window = MacWindowController.shared

  var body: some View {
    let account = viewModel.isLoggedIn ? viewModel.selectedAccount : nil
    NavigatorRow(
      title: "Account",
      subtitle: account?.name ?? "Not signed in",
      isSelected: window.showsAccount && !window.isProjectInFront
    ) {
      window.showAccount()
    } icon: {
      if let account {
        AvatarView(account: account, size: NavigatorMetrics.iconSize)
      } else {
        NavigatorSymbol(name: "person.fill", color: .gray)
      }
    }
  }
}

private extension String {
  /// The host and the port of a URL, which tell one dev server from another. The whole string when
  /// it has no host.
  var hostAndPort: String {
    guard let components = URLComponents(string: self), let host = components.host else {
      return self
    }
    return components.port.map { "\(host):\($0)" } ?? host
  }
}
#endif
