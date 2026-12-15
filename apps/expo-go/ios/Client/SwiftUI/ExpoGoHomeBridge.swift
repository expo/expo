// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import SwiftUI
import UIKit

@objc public class ExpoGoHomeBridge: NSObject {
  @objc public static let shared = ExpoGoHomeBridge()
  private weak var homeViewModel: HomeViewModel?

  private override init() {
    super.init()
  }

  func setHomeViewModel(_ viewModel: HomeViewModel) {
    self.homeViewModel = viewModel
  }

  /// Opens an app with optional snack session setup.
  /// - Parameters:
  ///   - url: The URL to open
  ///   - snackParams: Optional snack session parameters. If provided, sets up a snack session before opening.
  ///     - channel: (required) The snack channel ID
  ///     - snackId: The snack identifier for fetching from API (e.g., @username/snackname)
  ///     - code: Code files to host directly (for lessons/playgrounds)
  ///     - dependencies: Dependencies for the snack
  ///     - isStaging: Whether to use staging Snackpub
  ///     - isLesson: Whether this is a lesson session
  ///     - lessonId: The lesson ID
  ///     - lessonDescription: The lesson description
  ///     - name: Display name for the snack
  ///   - completion: Callback with success/failure
  @objc public func openApp(url: String, snackParams: NSDictionary?, completion: @escaping (Bool, String?) -> Void) {
    guard let appUrl = URL(string: url) else {
      completion(false, "Invalid URL: \(url)")
      return
    }

    #if targetEnvironment(macCatalyst)
    // On the Mac, a project keeps running behind Home. Opening it again shows it as it is.
    if snackParams == nil, EXKernel.sharedInstance().showProjectBehindHome(loadedFrom: appUrl) {
      completion(true, nil)
      return
    }
    #endif

    // First, so a new session replaces an expired one before the expiry check below.
    if signInFromLaunchURLIfPending(url: url, snackParams: snackParams, completion: completion) {
      return
    }

    let expiredMessage = consumeExpiredSessionMessage()

    if presentDeviceLoginIfPending(
      appUrl: appUrl,
      url: url,
      snackParams: snackParams,
      completion: completion
    ) {
      return
    }

    if let expiredMessage {
      showError(expiredMessage)
      completion(false, nil)
      return
    }

    // Determine status text based on what we're opening
    let isLesson = (snackParams?["isLesson"] as? Bool) == true
    let isPlayground = (snackParams?["isPlayground"] as? Bool) == true
    let isLessonLike = isLesson || isPlayground || snackParams?["lessonDescription"] != nil

    // Show loading overlay
    if isLessonLike {
      let sfSymbol = snackParams?["loadingIcon"] as? String ?? "book.fill"
      let icon = Self.makeLoadingIcon(sfSymbol: sfSymbol)
      let fixedDelay = snackParams?["loadingFixedDelay"] as? Double ?? 0
      let minDuration = fixedDelay > 0 ? 0 : 0.5  // Use minimum display duration unless a fixed delay is set
      EXKernel.sharedInstance().browserController?.showAppLoadingOverlay(withStatusText: "Preparing playground...", iconImage: icon, dismissDelay: minDuration, fixedDismissDelay: fixedDelay)
    } else {
      EXKernel.sharedInstance().browserController?.showAppLoadingOverlay(withStatusText: "Opening project...")
    }

    // For non-snack apps, open synchronously to avoid timing issues with native module registration.
    // The async Task wrapper was causing race conditions where the app would start before
    // native components were fully registered.
    guard let params = snackParams, let channel = params["channel"] as? String else {
      // Non-snack app: clear session and open synchronously
      // We're called from RCTExecuteOnMainQueue so we're already on the main thread
      MainActor.assumeIsolated {
        SnackEditingSession.shared.clearSession()
        DevMenuManager.shared.isLessonLikeSession = false
        ProjectSourceSession.begin()
      }
      EXKernel.sharedInstance().createNewApp(with: appUrl, initialProps: nil)
      completion(true, nil)
      return
    }

    // Require authentication for all snack opens, and verify ownership when possible.
    // Embedded snacks (lessons, playground, demo) have a "code" dict and are exempt.
    #if !targetEnvironment(simulator)
    if params["code"] == nil {
      // Not an embedded snack — require login at minimum
      guard let currentUser = authenticatedUsername() else {
        EXKernel.sharedInstance().browserController?.hideAppLoadingOverlay()
        showError("Sign in to Expo Go to open your Snack playgrounds.")
        completion(false, nil)
        return
      }

      // If snackId has @username prefix, verify it matches the signed-in user
      if let snackId = params["snackId"] as? String,
         let owner = ownerUsername(fromSnackId: snackId),
         owner != currentUser {
        EXKernel.sharedInstance().browserController?.hideAppLoadingOverlay()
        showError("This playground belongs to @\(owner). Sign in as @\(owner) to open it, or open one of your own.")
        completion(false, nil)
        return
      }
    }
    #endif

    // Snack app: need async for session setup
    Task { @MainActor in
      // 1. Clear session before any setup.
      // This ensures the FAB sees cleared state when the app starts loading.
      SnackEditingSession.shared.clearSession()

      // 2. Set up the snack session
      let isStaging = params["isStaging"] as? Bool ?? false
      let isLesson = params["isLesson"] as? Bool ?? false
      let lessonId = params["lessonId"] as? Int
      let lessonDescription = params["lessonDescription"] as? String
      let name = params["name"] as? String

      // Tell the dev menu whether this is a lesson-like session so it always shows the FAB
      DevMenuManager.shared.isLessonLikeSession = isLesson || isPlayground || lessonDescription != nil

      if let code = params["code"] as? [String: [String: Any]] {
        // Lesson/playground: code provided directly
        var snackFiles: [String: SnackFile] = [:]
        for (path, fileData) in code {
          let contents = fileData["contents"] as? String ?? ""
          let isAsset = fileData["type"] as? String == "ASSET"
          snackFiles[path] = SnackFile(path: path, contents: contents, isAsset: isAsset)
        }

        let dependencies = params["dependencies"] as? [String: [String: Any]] ?? [:]
        let snackId = params["snackId"] as? String ?? "new"

        await SnackEditingSession.shared.setupSessionWithCode(
          snackId: snackId,
          code: snackFiles,
          dependencies: dependencies,
          channel: channel,
          isStaging: isStaging,
          clearFirst: false,  // We already cleared above
          isLesson: isLesson,
          lessonId: lessonId,
          lessonDescription: lessonDescription,
          isEmbedded: true  // Use direct native transport, skip Snackpub WebSocket
        )
      } else if let snackId = params["snackId"] as? String {
        // Published snack: fetch code from API
        await SnackEditingSession.shared.setupSession(
          snackId: snackId,
          channel: channel,
          isStaging: isStaging,
          name: name
        )
      }

      // 3. Create the new app directly (not through linkingManager to avoid circular call)
      // The linking manager now routes through this bridge, so we call createNewApp directly.
      ProjectSourceSession.begin()
      EXKernel.sharedInstance().createNewApp(with: appUrl, initialProps: nil)
      completion(true, nil)
    }
  }

  private func consumeExpiredSessionMessage() -> String? {
    guard let message = sessionExpiredMessage() else {
      return nil
    }
    AuthenticationService.deactivateExpiredSession()
    return message
  }

  /// Signs in with the approved device code of the launch URL, then continues the open. True when the
  /// sign in has taken over the open. A failure only writes a log line: the open continues as before,
  /// and a requested sign in sheet still shows.
  private func signInFromLaunchURLIfPending(
    url: String,
    snackParams: NSDictionary?,
    completion: @escaping (Bool, String?) -> Void
  ) -> Bool {
    // Home first, so a request stays for the next attempt when Home is not ready.
    guard let homeViewModel, let request = LaunchURLDeviceLogin.take() else {
      return false
    }

    let browserController = EXKernel.sharedInstance().browserController
    browserController?.showAppLoadingOverlay(withStatusText: "Opening project...")
    Task { @MainActor in
      if await self.signIn(with: request, authService: homeViewModel.authService) {
        // The URL can also ask for the sign in sheet, as a fallback for a client without this flow.
        PendingDeviceLogin.shared.clear()
      } else {
        // The open can still stop at the sign in sheet or at an expired session.
        browserController?.hideAppLoadingOverlay()
      }
      self.openApp(url: url, snackParams: snackParams, completion: completion)
    }
    return true
  }

  @MainActor
  private func signIn(with request: LaunchURLDeviceLoginRequest, authService: AuthenticationService) async -> Bool {
    do {
      // The project opens after this call, so it must not wait long.
      let outcome = try await DeviceLoginService.poll(
        deviceCode: request.deviceCode,
        matchValue: request.matchValue,
        timeout: 10
      )
      guard case .session(let secret, let expiresAt) = outcome else {
        // Only the outcome: never log the device code or the session secret.
        print("[DeviceLogin] The launch URL could not sign in: \(outcome)")
        return false
      }
      guard await authService.completeLogin(with: secret, expiresAt: expiresAt) != .failed else {
        return false
      }
      guard authService.user != nil else {
        // No actor means no username, which the manifest check needs, so this is not a usable session.
        await authService.signOut()
        return false
      }
      return true
    } catch {
      print("[DeviceLogin] The launch URL could not sign in: \(error.localizedDescription)")
      return false
    }
  }

  /// True when a sign in has taken over the open, so the caller should stop and let it finish.
  private func presentDeviceLoginIfPending(
    appUrl: URL,
    url: String,
    snackParams: NSDictionary?,
    completion: @escaping (Bool, String?) -> Void
  ) -> Bool {
    let verificationURI = PendingDeviceLogin.shared.verificationURI(forProjectURL: appUrl)
    let alreadyGranted = verificationURI?.host.map {
      AuthenticationService.isDeviceLoginAlreadyGranted(forVerificationHost: $0)
    } ?? false

    guard !alreadyGranted, PendingDeviceLogin.shared.offerOnce(forProjectURL: appUrl) else {
      return false
    }

    UserDefaults.standard.set(true, forKey: "ExpoGoOnboardingFinished")

    Task { @MainActor in
      guard let homeViewModel else {
        // Home is not up yet, so leave the pending sign in for the next attempt.
        print("[DeviceLogin] Home is not ready, so the sign in sheet could not be presented yet.")
        completion(false, nil)
        return
      }

      // Declining still opens the project. The mismatch error then explains why it failed.
      if await homeViewModel.presentDeviceLogin(verificationURI: verificationURI) {
        if let host = verificationURI?.host, let username = AuthenticationService.currentUsername {
          AuthenticationService.recordDeviceLoginGrant(username: username, forVerificationHost: host)
        }
        PendingDeviceLogin.shared.clear()
      }
      self.openApp(url: url, snackParams: snackParams, completion: completion)
    }
    return true
  }

  /// Convenience overload for non-snack apps (no session setup needed)
  @objc public func openApp(url: String, completion: @escaping (Bool, String?) -> Void) {
    openApp(url: url, snackParams: nil, completion: completion)
  }

  /// Creates a blue gradient rounded-rect icon with a white SF Symbol, matching the style
  /// used for lesson rows and the demo project card in the home screen.
  private static func makeLoadingIcon(sfSymbol: String) -> UIImage {
    let size = CGSize(width: 80, height: 80)
    let cornerRadius: CGFloat = 25

    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { context in
      let rect = CGRect(origin: .zero, size: size)

      // Blue gradient background (matches expoBlue)
      let path = UIBezierPath(roundedRect: rect, cornerRadius: cornerRadius)
      path.addClip()

      let colors = [
        UIColor(red: 0.235, green: 0.624, blue: 0.996, alpha: 1).cgColor,  // #3c9ffe
        UIColor(red: 0.008, green: 0.455, blue: 0.875, alpha: 1).cgColor   // #0274df
      ]
      if let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors as CFArray, locations: [0, 1]) {
        context.cgContext.drawLinearGradient(gradient, start: CGPoint(x: size.width / 2, y: 0), end: CGPoint(x: size.width / 2, y: size.height), options: [])
      }

      // White SF Symbol centered
      let symbolConfig = UIImage.SymbolConfiguration(pointSize: 36, weight: .semibold)
      if let symbol = UIImage(systemName: sfSymbol, withConfiguration: symbolConfig)?.withTintColor(.white, renderingMode: .alwaysOriginal) {
        let symbolSize = symbol.size
        let symbolOrigin = CGPoint(x: (size.width - symbolSize.width) / 2, y: (size.height - symbolSize.height) / 2)
        symbol.draw(at: symbolOrigin)
      }
    }
  }

  private func ownerUsername(fromSnackId snackId: String) -> String? {
    guard snackId.hasPrefix("@"),
          let slashIndex = snackId.firstIndex(of: "/") else {
      return nil
    }
    return String(snackId[snackId.index(after: snackId.startIndex)..<slashIndex])
  }

  static let expiredSessionMessage =
    "Your Expo Go session has expired. Reload your project's preview and scan the new QR code to continue."

  /// Non-nil when the stored session has expired, which only device auth sessions record.
  @objc public func sessionExpiredMessage() -> String? {
    return AuthenticationService.isSessionExpired() ? Self.expiredSessionMessage : nil
  }

  @objc public func showError(_ message: String) {
    DispatchQueue.main.async { [weak self] in
      self?.homeViewModel?.showError(message)
    }
  }

  /// Only signs in. The error screen's Try Again is what reloads the project.
  @objc(offerDeviceLoginWithVerificationURI:)
  public func offerDeviceLogin(verificationURI: URL?) {
    Task { @MainActor in
      let signedIn = await self.homeViewModel?.presentDeviceLogin(verificationURI: verificationURI) ?? false
      if signedIn {
        if let host = verificationURI?.host, let username = AuthenticationService.currentUsername {
          AuthenticationService.recordDeviceLoginGrant(username: username, forVerificationHost: host)
        }
        PendingDeviceLogin.shared.clear()
      }
    }
  }

  @objc public func isAuthenticated() -> Bool {
    AuthenticationService.currentUsername != nil
  }

  func accountMismatchActionTitle(forUsername username: String) -> String? {
    let store = SessionStore.shared
    return AccountMismatchAction
      .resolve(username: username, sessions: store.sessions, activeSessionId: store.activeSession?.id)?
      .title(for: username)
  }

  @MainActor
  func resolveAccountMismatch(forUsername username: String, from presenter: UIViewController?) async -> Bool {
    guard let homeViewModel else {
      return false
    }
    let store = SessionStore.shared
    switch AccountMismatchAction.resolve(username: username, sessions: store.sessions, activeSessionId: store.activeSession?.id) {
    case .switchTo(let sessionId):
      await homeViewModel.switchToSession(id: sessionId)
      return true
    case .signIn:
      guard let presenter else {
        return false
      }
      return await presentAccountMismatchSignIn(username: username, viewModel: homeViewModel, from: presenter)
    case nil:
      return false
    }
  }

  @MainActor
  private func presentAccountMismatchSignIn(
    username: String,
    viewModel: HomeViewModel,
    from presenter: UIViewController
  ) async -> Bool {
    guard presenter.presentedViewController == nil else {
      return false
    }
    return await withCheckedContinuation { continuation in
      weak var presented: UIViewController?
      let signIn = AccountMismatchSignInView(
        username: username,
        viewModel: viewModel,
        completion: DeviceLoginCompletion { signedIn in
          continuation.resume(returning: signedIn)
        },
        onFinish: {
          presented?.dismiss(animated: true)
        }
      )
      let controller = UIHostingController(rootView: signIn)
      presented = controller
      presenter.present(controller, animated: true)
    }
  }

  @objc public func authenticatedUsername() -> String? {
    AuthenticationService.currentUsername
  }

  @objc public func addHistoryItem(withUrl url: String, name: String, iconUrl: String?) {
    DispatchQueue.main.async { [weak self] in
      self?.homeViewModel?.addToRecentlyOpened(url: url, name: name, iconUrl: iconUrl)
    }
  }
}

extension HomeViewModel {
  func openAppViaBridge(url: String) {
    isLoadingApp = true
    ExpoGoHomeBridge.shared.openApp(url: url) { [weak self] success, error in
      DispatchQueue.main.async {
        self?.isLoadingApp = false
        if !success, let error {
          EXKernel.sharedInstance().browserController?.hideAppLoadingOverlay()
          self?.showError(error)
        }
      }
    }
  }

  func openAppViaBridge(url: String, snackParams: NSDictionary) {
    isLoadingApp = true
    ExpoGoHomeBridge.shared.openApp(url: url, snackParams: snackParams) { [weak self] success, error in
      DispatchQueue.main.async {
        self?.isLoadingApp = false
        if !success, let error {
          EXKernel.sharedInstance().browserController?.hideAppLoadingOverlay()
          self?.showError(error)
        }
      }
    }
  }

  func connectViewModelToBridge() {
    ExpoGoHomeBridge.shared.setHomeViewModel(self)
  }
}
