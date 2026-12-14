// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import Combine

@MainActor
class HomeViewModel: ObservableObject {
  let authService: AuthenticationService
  let dataService: DataService
  let serverService: DevelopmentServerService
  let settingsManager: SettingsManager

  @Published var recentlyOpenedApps: [RecentlyOpenedApp] = []

  @Published var showingFeedbackForm = false
  @Published var errorToShow: ErrorInfo?
  @Published var isNetworkAvailable = true
  @Published var deviceLoginRequest: DeviceLoginRequest?

  @Published var user: UserActor?
  @Published var selectedAccountId: String?
  @Published var isAuthenticating = false
  @Published var isAuthenticated = false
  @Published var sessions: [StoredSession] = []
  @Published var activeSessionId: String?

  @Published var developmentServers: [DevelopmentServer] = []
  @Published var projects: [ExpoProject] = []
  @Published var snacks: [Snack] = []
  @Published var totalProjectCount: Int = 0
  @Published var isLoadingData = false
  @Published var isLoadingApp = false
  @Published var pendingLessonId: Int?
  @Published var dataError: APIError?

  private var cancellables = Set<AnyCancellable>()
  private let persistenceManager = PersistenceManager.shared

  var selectedAccount: Account? { authService.selectedAccount }
  var isLoggedIn: Bool { authService.isLoggedIn }
  var hasStoredSessions: Bool { !sessions.isEmpty }
  var accountSwitcherSections: [AccountSwitcherSection] {
    AccountSwitcherSections.make(sessions: sessions, activeSessionId: activeSessionId)
  }

  var shakeToShowDevMenu: Bool { settingsManager.shakeToShowDevMenu }
  var threeFingerLongPressEnabled: Bool { settingsManager.threeFingerLongPressEnabled }
  var selectedTheme: Int { settingsManager.selectedTheme }
  var buildInfo: [String: Any] { settingsManager.buildInfo }

  convenience init() {
    self.init(
      authService: AuthenticationService(),
      dataService: DataService(),
      serverService: DevelopmentServerService(),
      settingsManager: SettingsManager()
    )
  }

  init(
    authService: AuthenticationService,
    dataService: DataService,
    serverService: DevelopmentServerService,
    settingsManager: SettingsManager
  ) {
    self.authService = authService
    self.dataService = dataService
    self.serverService = serverService
    self.settingsManager = settingsManager

    loadRecentlyOpenedApps()
    setupSubscriptions()
    connectViewModelToBridge()
  }

  func onViewWillAppear() {
    serverService.setSessionSecret(authService.sessionSecret)

    if isAuthenticated, let account = selectedAccount {
      dataService.startPolling(accountName: account.name)
    }

    if serverService.hasGrantedNetworkPermission || DevelopmentServerService.isSimulator {
      serverService.startDiscovery()
    }

    Task {
      await refreshData()
    }
  }

  func onViewDidDisappear() {
    dataService.stopPolling()
    serverService.stopDiscovery()
  }

  @discardableResult
  func signIn() async -> Bool {
    let hadSession = isAuthenticated
    do {
      return updateHomeAfterLogin(try await authService.signIn(), hadSession: hadSession)
    } catch {
      showError("Failed to sign in")
      return false
    }
  }

  @discardableResult
  func signUp() async -> Bool {
    let hadSession = isAuthenticated
    do {
      return updateHomeAfterLogin(try await authService.signUp(), hadSession: hadSession)
    } catch {
      showError("Failed to sign up")
      return false
    }
  }

  @discardableResult
  func ssoLogin() async -> Bool {
    let hadSession = isAuthenticated
    do {
      return updateHomeAfterLogin(try await authService.ssoLogin(), hadSession: hadSession)
    } catch {
      showError("Failed to sign in with SSO")
      return false
    }
  }

  @discardableResult
  func completeLogin(with sessionSecret: String) async -> Bool {
    let hadSession = isAuthenticated
    return updateHomeAfterLogin(await authService.completeLogin(with: sessionSecret), hadSession: hadSession)
  }

  private func updateHomeAfterLogin(_ outcome: LoginOutcome?, hadSession: Bool) -> Bool {
    guard let outcome, outcome != .failed else {
      return false
    }
    if case .alreadySignedIn(let username) = outcome {
      errorToShow = ErrorInfo(message: "You're already signed in as \(username).", title: "Already signed in")
    }
    if hadSession {
      clearRecentlyOpenedApps()
      dataService.clearData()
    }
    startPollingSelectedAccount()
    return true
  }

  func signOut() {
    clearRecentlyOpenedApps()
    dataService.clearData()
    dataService.stopPolling()
    Task {
      await authService.signOut()
      startPollingSelectedAccount()
    }
  }

  private func startPollingSelectedAccount() {
    if let account = selectedAccount {
      dataService.startPolling(accountName: account.name)
    }
  }

  func selectAccount(accountId: String, sessionId: String) async {
    if sessionId == activeSessionId {
      authService.selectAccount(accountId: accountId)
    } else {
      authService.selectAccount(accountId, inSession: sessionId)
      dataService.clearData()
      await authService.switchSession(id: sessionId)
    }
    clearRecentlyOpenedApps()
    startPollingSelectedAccount()
  }

  func switchToSession(id: String) async {
    guard let session = sessions.first(where: { $0.id == id }) else {
      return
    }
    if let accountId = session.selectedAccountId ?? session.accounts.first?.id {
      await selectAccount(accountId: accountId, sessionId: id)
    } else {
      dataService.clearData()
      await authService.switchSession(id: id)
      clearRecentlyOpenedApps()
      startPollingSelectedAccount()
    }
  }

  func signOut(sessionId: String) {
    if sessionId == activeSessionId {
      signOut()
    } else {
      authService.removeSession(id: sessionId)
    }
  }

  func refreshData() async {
    guard let account = selectedAccount else { return }

    async let fetchTask: Void = dataService.fetchProjectsAndData(accountName: account.name)
    async let remoteTask: Void = serverService.refreshRemoteSessions()

    _ = await (fetchTask, remoteTask)
  }

  func addToRecentlyOpened(url: String, name: String, iconUrl: String? = nil) {
    let normalizedUrl = normalizeUrl(url)
#if targetEnvironment(macCatalyst)
    let folderPath = LocalProjectController.shared.folderPath(servingURL: url)
#else
    let folderPath: String? = nil
#endif

    // Update permalinks are unique per published update, so entries for the same app are
    // matched by name instead of URL to avoid one row per update.
    let isDuplicate: (RecentlyOpenedApp) -> Bool = {
      normalizeUrl($0.url) == normalizedUrl
        || (isUpdatePermalink($0.url) && isUpdatePermalink(url) && $0.name == name)
    }

    if let existingIndex = recentlyOpenedApps.firstIndex(where: isDuplicate) {
      let existingApp = recentlyOpenedApps[existingIndex]

      if existingApp.name == name && iconUrl != nil && existingApp.iconUrl == nil {
        var updatedApp = existingApp
        updatedApp.iconUrl = iconUrl
        updatedApp.folderPath = folderPath
        recentlyOpenedApps[existingIndex] = updatedApp
        persistenceManager.saveRecentlyOpened(recentlyOpenedApps)
        return
      }

      recentlyOpenedApps.removeAll(where: isDuplicate)
    }

    let newApp = RecentlyOpenedApp(
      name: name,
      url: url,
      timestamp: Date(),
      isEasUpdate: false,
      iconUrl: iconUrl,
      folderPath: folderPath
    )

    recentlyOpenedApps.insert(newApp, at: 0)

    if recentlyOpenedApps.count > 10 {
      recentlyOpenedApps = Array(recentlyOpenedApps.prefix(10))
    }

    persistenceManager.saveRecentlyOpened(recentlyOpenedApps)
  }

  /// Opens the folder of an entry whose project came from a dev server that Expo Go started for a folder.
  /// That server stops with the folder, so its URL alone cannot open the project again.
  /// Returns `false` for any other entry.
  func openFolder(of app: RecentlyOpenedApp) -> Bool {
#if targetEnvironment(macCatalyst)
    if let folderPath = app.folderPath {
      LocalProjectController.shared.openFolder(atPath: folderPath)
      return true
    }
#endif
    return false
  }

  func clearRecentlyOpenedApps() {
    recentlyOpenedApps = []
    persistenceManager.saveRecentlyOpened([])
  }

  private func loadRecentlyOpenedApps() {
    recentlyOpenedApps = persistenceManager.loadRecentlyOpened()
      .sorted(by: { $0.timestamp > $1.timestamp })
  }

  func openApp(url: String) {
    // Home gets URLs as the user gave them (QR, recents, dev servers, initial URL). Deep links are resolved by
    // `EXKernelLinkingManager.openUrl:` before they reach the bridge, so this is the only other resolve point.
    let resolved = URL(string: url).map { EXKernelLinkingManager.resolveLaunchUrl($0).absoluteString } ?? url
    openAppViaBridge(url: resolved)
  }

  func openApp(url: String, snackParams: NSDictionary) {
    LaunchURLDeviceLogin.clear()
    openAppViaBridge(url: url, snackParams: snackParams)
  }

  func updateShakeGesture(_ enabled: Bool) {
    settingsManager.updateShakeGesture(enabled)
  }

  func updateThreeFingerGesture(_ enabled: Bool) {
    settingsManager.updateThreeFingerGesture(enabled)
  }

  func updateTheme(_ themeIndex: Int) {
    settingsManager.updateTheme(themeIndex)
  }

  func showFeedbackForm() {
    showingFeedbackForm = true
  }

  func showError(_ message: String, apiError: APIError? = nil) {
    errorToShow = ErrorInfo(message: message, apiError: apiError)
  }

  /// Presents the device login sheet and resolves once the user signs in or backs out.
  func presentDeviceLogin(verificationURI: URL?) async -> Bool {
    await withCheckedContinuation { continuation in
      deviceLoginRequest?.completion.resolve(false)
      deviceLoginRequest = DeviceLoginRequest(
        verificationURI: verificationURI,
        completion: DeviceLoginCompletion { signedIn in
          continuation.resume(returning: signedIn)
        }
      )
    }
  }

  private func setupSubscriptions() {
    authService.$user
      .sink { [weak self] in self?.user = $0 }
      .store(in: &cancellables)

    authService.$selectedAccountId
      .sink { [weak self] in self?.selectedAccountId = $0 }
      .store(in: &cancellables)

    authService.$isAuthenticating
      .sink { [weak self] in self?.isAuthenticating = $0 }
      .store(in: &cancellables)

    authService.$isAuthenticated
      .sink { [weak self] isAuthenticated in
        self?.isAuthenticated = isAuthenticated
        self?.serverService.setSessionSecret(self?.authService.sessionSecret)
      }
      .store(in: &cancellables)

    authService.$sessions
      .sink { [weak self] in self?.sessions = $0 }
      .store(in: &cancellables)

    authService.$activeSessionId
      .sink { [weak self] id in
        self?.activeSessionId = id
        self?.serverService.setSessionSecret(self?.authService.sessionSecret)
      }
      .store(in: &cancellables)

    dataService.$projects
      .sink { [weak self] in self?.projects = $0 }
      .store(in: &cancellables)

    dataService.$snacks
      .sink { [weak self] in self?.snacks = $0 }
      .store(in: &cancellables)

    dataService.$totalProjectCount
      .sink { [weak self] in self?.totalProjectCount = $0 }
      .store(in: &cancellables)

    dataService.$isLoadingData
      .sink { [weak self] in self?.isLoadingData = $0 }
      .store(in: &cancellables)

    dataService.$dataError
      .sink { [weak self] in self?.dataError = $0 }
      .store(in: &cancellables)

    serverService.$developmentServers
      .sink { [weak self] in self?.developmentServers = $0 }
      .store(in: &cancellables)

    settingsManager.objectWillChange
      .sink { [weak self] _ in
        self?.objectWillChange.send()
      }
      .store(in: &cancellables)

    authService.$user
      .combineLatest(authService.$selectedAccountId)
      .sink { [weak self] user, selectedAccountId in
        guard let self, let user, let selectedAccountId,
          let account = user.accounts.first(where: { $0.id == selectedAccountId }) else {
          return
        }
        self.dataService.startPolling(accountName: account.name)
      }
      .store(in: &cancellables)
  }
}

struct ErrorInfo: Identifiable {
  let id = UUID()
  let message: String
  let title: String
  let apiError: APIError?

  init(message: String, title: String = "Error", apiError: APIError? = nil) {
    self.message = message
    self.title = title
    self.apiError = apiError
  }
}

struct RecentlyOpenedApp: Identifiable, Codable {
  var id = UUID()
  let name: String
  let url: String
  let timestamp: Date
  let isEasUpdate: Bool
  var iconUrl: String?
  var folderPath: String?
}

struct DevelopmentServer: Identifiable, Equatable {
  var id: String { url }
  let url: String
  let description: String
  let source: String
  let isRunning: Bool
  var iconUrl: String?
}

struct ExpoProject: Identifiable, Codable, Equatable {
  let id: String
  let name: String
  let fullName: String
  let description: String?
  let latestUpdateUrl: String?
  let firstTwoBranches: [Branch]
}

enum ExpoGoError: Error {
  case invalidURL
  case noSessionSecret
  case notImplemented(String)
  case missingURLScheme
}

struct DeviceLoginRequest: Identifiable {
  let id = UUID()
  let verificationURI: URL?
  let completion: DeviceLoginCompletion
}

/// Wraps a device login result so success, cancel, and dismiss paths can each call it without a double resume.
@MainActor
final class DeviceLoginCompletion {
  private var handler: ((Bool) -> Void)?

  init(_ handler: @escaping (Bool) -> Void) {
    self.handler = handler
  }

  func resolve(_ signedIn: Bool) {
    guard let handler else { return }
    self.handler = nil
    handler(signedIn)
  }
}
