// Copyright 2015-present 650 Industries. All rights reserved.

#if targetEnvironment(macCatalyst)
import Combine
import os
import UIKit
import UniformTypeIdentifiers

/// Runs the dev server of a folder on this Mac and opens the project in Expo Go, so that a project
/// runs without a terminal. One folder is open at a time.
///
/// Call it on the main queue.
@objc(EXLocalProjectController)
final class LocalProjectController: NSObject, ObservableObject {
  @objc static let shared = LocalProjectController()

  enum State: Equatable {
    case idle
    case checking
    case installing
    case starting
    case running(URL)
    case failed(message: String, canInstall: Bool)

    var isBusy: Bool {
      switch self {
      case .checking, .installing, .starting: return true
      case .idle, .running, .failed: return false
      }
    }

    var isRunning: Bool {
      if case .running = self {
        return true
      }
      return false
    }
  }

  struct LogLine: Identifiable {
    let id: Int
    let text: String
  }

  struct RecentFolder {
    let url: URL
    fileprivate let bookmark: Data

    var name: String {
      return url.lastPathComponent
    }
  }

  @Published private(set) var state: State = .idle {
    didSet {
      updateIsFolderProjectInFront()
    }
  }
  @Published private(set) var folder: URL?
  /// Whether the project in front is the folder's, so that Open in Expo Go has nothing to open.
  @Published private(set) var isFolderProjectInFront = false
  @Published private(set) var log: [LogLine] = []
  private(set) var recentFolders: [RecentFolder] = []
  /// Whether the project opens once the dev server runs: after Open Folder, and after Restart while the
  /// project is in front. Restart from Home stays on Home.
  private(set) var opensProjectOnStart = false

  private var process: DevServerProcess?
  // A stopped dev server can hold its port until its process group ends.
  private let stoppingProcesses = DispatchGroup()
  private var port: Int?
  /// The port of the last dev server that Expo Go started. A new server takes it again when it is free.
  private var previousPort: Int?
  private var searchPath: String?
  private var pendingStatusCheck: DispatchWorkItem?
  private var startDeadline = Date.distantFuture
  private var hasRetriedPort = false
  private var portIsInUse = false
  private var nextLogLineID = 0
  // Each run gets a new number, so that the callbacks of a stopped run change nothing.
  private var run = 0

  // Trims the log in chunks, so that the log view appends most of the time instead of starting over.
  private static let maximumLogLines = 5000
  private static let logTrimChunk = 500
  private static let startTimeout: TimeInterval = 120
  private static let statusCheckInterval: TimeInterval = 0.5
  private static let shellTimeout: TimeInterval = 5
  private static let maximumRecentFolders = 10
  private static let recentFoldersKey = "EXLocalProjectRecentFolders"
  private static let installers = "Homebrew, Volta, mise, asdf, fnm and nvm"

  // The app loader asks from its own queue.
  private static let runningPort = OSAllocatedUnfairLock<Int?>(initialState: nil)

  private static let statusSession = URLSession(configuration: .ephemeral)

  private override init() {
    super.init()
    recentFolders = Self.loadRecentFolders()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(applicationWillTerminate),
      name: UIApplication.willTerminateNotification,
      object: nil
    )
    for name in [Notification.Name.exKernelBridgeDidForeground, .exKernelBridgeDidBackground] {
      NotificationCenter.default.addObserver(
        self,
        selector: #selector(appDidForegroundOrBackground),
        name: name,
        object: nil
      )
    }
  }

  /// Whether a URL leads to a dev server that Expo Go started for a folder and that still runs.
  /// Such a project needs no sign-in, because no Expo account connects Expo Go to it.
  @objc(ownsDevServerAtURL:)
  static func ownsDevServer(at url: URL?) -> Bool {
    guard let url else {
      return false
    }
    return LocalDevServer.isOwnedLocalServer(url, runningPort: runningPort.withLock { $0 })
  }

  // MARK: - Commands

  /// Asks for a folder, then opens it.
  func chooseFolder() {
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
    picker.delegate = self
    Self.topViewController()?.present(picker, animated: true)
  }

  /// Opens a folder. For the folder that is open already, a running dev server opens its project
  /// again, and a dev server on its way only shows its state.
  func open(_ folder: URL) {
    addRecentFolder(folder)
    MacWindowController.shared.hasLogPanel = true
    opensProjectOnStart = true
    if
      let openFolder = self.folder,
      LocalProject.isSameFolder(openFolder.path, folder.path, resolvingSymlinks: Self.resolvingSymlinks)
    {
      switch state {
      case .running:
        openInExpoGo()
        return
      case .checking, .installing, .starting:
        return
      case .idle, .failed:
        break
      }
    }
    stopProcess()
    self.folder = folder
    state = .idle
    log = []
    hasRetriedPort = false
    check()
  }

  func openRecentFolder(_ recentFolder: RecentFolder) {
    guard let url = Self.resolve(recentFolder.bookmark) else {
      removeRecentFolders { $0.url == recentFolder.url }
      showMissingFolderAlert(named: recentFolder.name, removedFromOpenRecent: true)
      return
    }
    open(url)
  }

  /// Opens a folder of Recently Opened in Home.
  func openFolder(atPath path: String) {
    var isDirectory: ObjCBool = false
    guard FileManager.default.fileExists(atPath: path, isDirectory: &isDirectory), isDirectory.boolValue else {
      showMissingFolderAlert(named: (path as NSString).lastPathComponent, removedFromOpenRecent: false)
      return
    }
    open(URL(fileURLWithPath: path, isDirectory: true))
  }

  /// The folder of the running dev server that serves a URL, so that Recently Opened in Home can open the
  /// folder again after the server stops.
  func folderPath(servingURL url: String) -> String? {
    guard let folder, Self.ownsDevServer(at: URL(string: url)) else {
      return nil
    }
    return folder.path
  }

  func clearRecentFolders() {
    removeRecentFolders { _ in true }
  }

  /// Stops the dev server and leaves the folder. A project of the folder in front goes Home, and it
  /// stops.
  @MainActor
  func closeFolder() {
    // After Stop, only `previousPort` names the server that the project loaded from.
    let projectPort = port ?? previousPort
    if isVisibleApp(onPort: projectPort) {
      DevMenuManager.shared.goHome()
    }
    stopProjectBehindHome(onPort: projectPort)
    stopProcess()
    folder = nil
    state = .idle
    log = []
    MacWindowController.shared.hasLogPanel = false
    MacWindowController.shared.showsDevServerLogs = false
  }

  func stop() {
    stopProcess()
    state = .idle
  }

  func restart() {
    // Only a project in front opens again, to connect to the new server. After Stop, only `previousPort`
    // names the server that it loaded from.
    opensProjectOnStart = isVisibleApp(onPort: previousPort)
    stopProcess()
    hasRetriedPort = false
    check()
  }

  func installDependencies() {
    guard let folder else {
      return
    }
    stopProcess()
    state = .installing
    let packageManager = LocalProject(root: folder.path, fileSystem: FileManager.default).packageManager
    let command = packageManager.installCommand
    withSearchPath(canInstall: true) { [self] in
      launch(command, canInstall: true) { [self] termination in
        if termination.isSuccess {
          check()
        } else {
          fail(
            "`\(command.joined(separator: " "))` stopped with \(termination.description). "
              + "Fix the cause that the log shows, then click Install Dependencies again.",
            canInstall: true
          )
        }
      }
    }
  }

  /// Opens the project, the way the "+" button of Home opens a URL.
  func openInExpoGo() {
    guard case .running(let url) = state else {
      return
    }
    let resolvedURL = EXKernelLinkingManager.resolveLaunchUrl(url).absoluteString
    ExpoGoHomeBridge.shared.openApp(url: resolvedURL) { success, error in
      DispatchQueue.main.async {
        if !success, let error {
          EXKernel.sharedInstance().browserController?.hideAppLoadingOverlay()
          ExpoGoHomeBridge.shared.showError(error)
        }
      }
    }
  }

  // MARK: - Steps

  private func check() {
    guard let folder else {
      return
    }
    state = .checking
    let run = self.run
    let project = LocalProject(root: folder.path, fileSystem: FileManager.default)
    let expoGoSDKMajor = Int(Versions.sharedInstance.majorVersion)
    DispatchQueue.global(qos: .userInitiated).async {
      let status = project.status(expoGoSDKMajor: expoGoSDKMajor)
      DispatchQueue.main.async { [self] in
        guard run == self.run else {
          return
        }
        switch status {
        case .ready:
          withSearchPath(canInstall: false) { [self] in
            afterStoppedProcessesEnd { [self] in
              start(from: LocalDevServer.firstPort, preferring: previousPort)
            }
          }
        case .needsInstall, .unreadableSDKVersion:
          fail(status.failureMessage ?? "", canInstall: true)
        case .sdkMismatch, .notAnExpoProject:
          fail(status.failureMessage ?? "", canInstall: false)
        }
      }
    }
  }

  /// Gives the PATH for commands. Reads it from the login shell once for the life of the app.
  /// - Parameter canInstall: Whether the step that needs the PATH is the install, which a failure offers again.
  private func withSearchPath(canInstall: Bool, _ body: @escaping () -> Void) {
    if searchPath != nil {
      body()
      return
    }
    let run = self.run
    let home = NSHomeDirectory()
    let shell = ProcessInfo.processInfo.environment["SHELL"] ?? "/bin/zsh"
    do {
      try DevServerProcess.output(
        of: [shell, "-ilc", NodeSearchPath.shellCommand],
        directory: home,
        timeout: Self.shellTimeout
      ) { [self] output in
        let shellPath = NodeSearchPath.shellPath(fromOutput: output)
        let searchPath = NodeSearchPath.searchPath(
          shellPath: shellPath,
          home: home,
          xdgDataHome: ProcessInfo.processInfo.environment["XDG_DATA_HOME"],
          fileSystem: FileManager.default
        )
        guard run == self.run else {
          return
        }
        guard NodeSearchPath.executable(named: "node", inSearchPath: searchPath, fileSystem: FileManager.default) != nil else {
          let (step, button) = canInstall ? ("install the dependencies", "Install Dependencies") : ("start the dev server", "Restart")
          fail(
            "Expo Go cannot find Node.js, so it cannot \(step). It looked in the PATH of \(shell) and "
              + "in the folders of \(Self.installers). Install Node.js from https://nodejs.org, "
              + "then click \(button).",
            canInstall: canInstall
          )
          return
        }
        self.searchPath = searchPath
        body()
      }
    } catch {
      fail(error.localizedDescription, canInstall: canInstall)
    }
  }

  private func afterStoppedProcessesEnd(_ body: @escaping () -> Void) {
    let run = self.run
    stoppingProcesses.notify(queue: .main) { [self] in
      if run == self.run {
        body()
      }
    }
  }

  private func start(from firstPort: Int, preferring preferredPort: Int? = nil) {
    guard let folder else {
      return
    }
    let port = LocalDevServer.firstFreePort(preferring: preferredPort, from: firstPort, isFree: Self.isPortFree)
    guard let port else {
      fail(
        "Expo Go cannot start the dev server, because no port from \(firstPort) up is free. "
          + "Stop other dev servers, then click Restart.",
        canInstall: false
      )
      return
    }
    // A project behind Home loaded from the server that ran before this one.
    MainActor.assumeIsolated {
      stopProjectBehindHome(onPort: previousPort)
    }
    state = .starting
    self.port = port
    previousPort = port
    portIsInUse = false
    let command = LocalProject(root: folder.path, fileSystem: FileManager.default).startCommand(port: port)
    launch(command, canInstall: false) { [self] termination in
      if portIsInUse && !hasRetriedPort {
        // Another process took the port after Expo Go found it free.
        hasRetriedPort = true
        start(from: port + 1)
        return
      }
      let lastLines = log.suffix(5).map(\.text).filter { !$0.isEmpty }.joined(separator: "\n")
      fail(
        "The dev server stopped with \(termination.description). Fix the cause that the log shows, "
          + "then click Restart.\n\n\(lastLines)",
        canInstall: false
      )
    }
    startDeadline = Date().addingTimeInterval(Self.startTimeout)
    checkStatus(port: port, run: run)
  }

  private func launch(
    _ command: [String],
    canInstall: Bool,
    onFinish: @escaping (DevServerProcess.Termination) -> Void
  ) {
    guard let folder, let searchPath, let executable = command.first else {
      return
    }
    guard executable.hasPrefix("/")
      || NodeSearchPath.executable(named: executable, inSearchPath: searchPath, fileSystem: FileManager.default) != nil
    else {
      fail(
        "Expo Go cannot find `\(executable)` in the PATH of your login shell or in the usual install folders "
          + "(\(Self.installers)). Install it, or open a terminal in the project folder and run "
          + "`\(command.joined(separator: " "))` there.",
        canInstall: canInstall
      )
      return
    }
    appendLog(["$ " + command.joined(separator: " ")])
    let run = self.run
    do {
      process = try DevServerProcess(
        command: command,
        directory: folder.path,
        searchPath: searchPath,
        onOutput: { [weak self] _, lines in
          guard let self, run == self.run else {
            return
          }
          self.handleOutput(lines)
        },
        onExit: { [weak self] _ in
          guard let self, run == self.run else {
            return
          }
          // The sign-in exception ends with the server, not with its last output.
          self.setRunningPort(nil)
        },
        onFinish: { [weak self] termination in
          guard let self, run == self.run else {
            return
          }
          self.process = nil
          onFinish(termination)
        }
      )
    } catch {
      fail(error.localizedDescription, canInstall: canInstall)
    }
  }

  private func handleOutput(_ output: [String]) {
    let lines = output.map(DevServerLog.plainText(of:))
    appendLog(lines)
    if let port, lines.contains(where: { DevServerLog.portInUse(in: $0) == port }) {
      portIsInUse = true
    }
  }

  /// Asks Metro for its status until it runs for this folder. Only the status shows that the server on
  /// the port is this project's.
  private func checkStatus(port: Int, run: Int) {
    pendingStatusCheck?.cancel()
    guard run == self.run, port == self.port, state == .starting, let folder else {
      return
    }
    guard Date() < startDeadline else {
      stopProcess()
      fail(
        "The dev server did not start within \(Int(Self.startTimeout / 60)) minutes. "
          + "Fix the cause that the log shows, then click Restart.",
        canInstall: false
      )
      return
    }
    let url = URL(string: "http://127.0.0.1:\(port)/status")!
    Self.statusSession.dataTask(with: URLRequest(url: url, timeoutInterval: 2)) { data, response, _ in
      let body = data.map { String(decoding: $0, as: UTF8.self) }
      let projectRoot = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "X-React-Native-Project-Root")
      DispatchQueue.main.async { [self] in
        guard run == self.run, port == self.port, state == .starting, process?.hasExited == false else {
          return
        }
        let isRunning = LocalDevServer.isRunning(
          statusBody: body,
          projectRootHeader: projectRoot,
          projectRoot: folder.path,
          resolvingSymlinks: Self.resolvingSymlinks
        )
        if isRunning {
          didStart(port: port)
          return
        }
        let next = DispatchWorkItem { [weak self] in
          self?.checkStatus(port: port, run: run)
        }
        pendingStatusCheck?.cancel()
        pendingStatusCheck = next
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.statusCheckInterval, execute: next)
      }
    }.resume()
  }

  private func didStart(port: Int) {
    setRunningPort(port)
    state = .running(URL(string: "exp://\(LocalDevServer.host):\(port)")!)
    if opensProjectOnStart {
      openInExpoGo()
    }
  }

  private func fail(_ message: String, canInstall: Bool) {
    state = .failed(message: message, canInstall: canInstall)
  }

  private func stopProcess() {
    run += 1
    pendingStatusCheck?.cancel()
    pendingStatusCheck = nil
    if let process {
      stoppingProcesses.enter()
      process.stop(then: stoppingProcesses.leave)
    }
    process = nil
    port = nil
    setRunningPort(nil)
  }

  /// Whether the project in front loads from a dev server that Expo Go started at the port.
  private func isVisibleApp(onPort port: Int?) -> Bool {
    let visibleApp: EXKernelAppRecord? = EXKernel.sharedInstance().visibleApp
    guard let manifestURL = visibleApp?.appLoader.manifestUrl else {
      return false
    }
    return LocalDevServer.isOwnedLocalServer(manifestURL, runningPort: port)
  }

  /// Stops the project that keeps running behind Home when it loaded from a dev server that Expo Go
  /// started at the port. Without that server, it can show again but it cannot load again.
  @MainActor
  private func stopProjectBehindHome(onPort port: Int?) {
    let kernel = EXKernel.sharedInstance()
    if
      let manifestURL = kernel.projectBehindHome?.appLoader.manifestUrl,
      LocalDevServer.isOwnedLocalServer(manifestURL, runningPort: port)
    {
      kernel.stopProjectBehindHome()
    }
  }

  private func updateIsFolderProjectInFront() {
    let isInFront = state.isRunning && isVisibleApp(onPort: port)
    if isInFront != isFolderProjectInFront {
      isFolderProjectInFront = isInFront
    }
  }

  @objc private func appDidForegroundOrBackground() {
    // The kernel posts these notifications before it changes the visible app.
    DispatchQueue.main.async { [self] in
      updateIsFolderProjectInFront()
    }
  }

  private func setRunningPort(_ port: Int?) {
    Self.runningPort.withLock { $0 = port }
  }

  private func appendLog(_ lines: [String]) {
    log += lines.map { text in
      defer { nextLogLineID += 1 }
      return LogLine(id: nextLogLineID, text: text)
    }
    if log.count > Self.maximumLogLines + Self.logTrimChunk {
      log.removeFirst(log.count - Self.maximumLogLines)
    }
  }

  @objc private func applicationWillTerminate() {
    stopProcess()
  }

  private static func topViewController() -> UIViewController? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
    var viewController = (windows.first(where: \.isKeyWindow) ?? windows.first)?.rootViewController
    while let presented = viewController?.presentedViewController {
      viewController = presented
    }
    return viewController
  }

  private static func resolvingSymlinks(_ path: String) -> String {
    return URL(fileURLWithPath: path).resolvingSymlinksInPath().path
  }

  // Node.js listens with SO_REUSEADDR, so the connections of a server that just stopped, which wait in
  // TIME_WAIT for 30 seconds, do not keep it from the port. The probe sets it too, else a restarted server
  // moves to the next port. With it, a bind to one address succeeds beside a server that listens on all
  // addresses, and the reverse, so the probe binds to both kinds, for IPv4 and for IPv6. Expo CLI also
  // checks the LAN address: a server there makes it quit with "Port <port> is unavailable", and Expo Go
  // then tries the next port.
  private static func isPortFree(_ port: Int) -> Bool {
    return !["127.0.0.1", "0.0.0.0", "::1", "::"].contains { isTaken(port, at: $0) }
  }

  /// Whether a process listens on the port at the address. Only EADDRINUSE and EACCES from `bind` say so.
  /// Any other failure, such as for `::1` on a Mac without IPv6, says nothing about the port, and Expo CLI
  /// checks the port again when it starts.
  private static func isTaken(_ port: Int, at host: String) -> Bool {
    var hints = addrinfo()
    hints.ai_flags = AI_NUMERICHOST
    hints.ai_socktype = SOCK_STREAM
    var addresses: UnsafeMutablePointer<addrinfo>?
    guard getaddrinfo(host, String(port), &hints, &addresses) == 0, let address = addresses?.pointee else {
      return false
    }
    defer { freeaddrinfo(addresses) }
    let descriptor = socket(address.ai_family, address.ai_socktype, address.ai_protocol)
    guard descriptor >= 0 else {
      return false
    }
    defer { close(descriptor) }
    var on: Int32 = 1
    let size = socklen_t(MemoryLayout<Int32>.size)
    guard
      setsockopt(descriptor, SOL_SOCKET, SO_REUSEADDR, &on, size) == 0,
      // The IPv4 addresses have probes of their own.
      address.ai_family != AF_INET6 || setsockopt(descriptor, IPPROTO_IPV6, IPV6_V6ONLY, &on, size) == 0
    else {
      return false
    }
    return Darwin.bind(descriptor, address.ai_addr, address.ai_addrlen) != 0 && (errno == EADDRINUSE || errno == EACCES)
  }

  // MARK: - Recent folders

  private func addRecentFolder(_ url: URL) {
    guard let bookmark = Self.bookmark(for: url) else {
      return
    }
    recentFolders.removeAll { $0.url.standardizedFileURL == url.standardizedFileURL }
    recentFolders.insert(RecentFolder(url: url, bookmark: bookmark), at: 0)
    recentFolders = Array(recentFolders.prefix(Self.maximumRecentFolders))
    saveRecentFolders()
  }

  private func removeRecentFolders(where shouldBeRemoved: (RecentFolder) -> Bool) {
    recentFolders.removeAll(where: shouldBeRemoved)
    saveRecentFolders()
  }

  private func saveRecentFolders() {
    UserDefaults.standard.set(recentFolders.map(\.bookmark), forKey: Self.recentFoldersKey)
    UIMenuSystem.main.setNeedsRebuild()
  }

  private static func loadRecentFolders() -> [RecentFolder] {
    let bookmarks = UserDefaults.standard.array(forKey: recentFoldersKey) as? [Data] ?? []
    return bookmarks.compactMap { bookmark in
      resolve(bookmark).map { RecentFolder(url: $0, bookmark: bookmark) }
    }
  }

  // Expo Go is not sandboxed, so a plain bookmark gives access to the folder. A security-scoped one
  // would add nothing.
  private static func bookmark(for url: URL) -> Data? {
    return try? url.bookmarkData()
  }

  /// The folder of a bookmark, or `nil` when it no longer exists. A bookmark follows a folder into the
  /// Trash, so a folder there counts as gone.
  private static func resolve(_ bookmark: Data) -> URL? {
    var isStale = false
    let url = try? URL(resolvingBookmarkData: bookmark, bookmarkDataIsStale: &isStale)
    var isDirectory: ObjCBool = false
    guard
      let url,
      !url.pathComponents.contains(".Trash"),
      FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory),
      isDirectory.boolValue
    else {
      return nil
    }
    return url
  }

  private func showMissingFolderAlert(named name: String, removedFromOpenRecent: Bool) {
    let alert = UIAlertController(
      title: "“\(name)” cannot be opened",
      message: (removedFromOpenRecent
        ? "The folder was moved or deleted, so Expo Go removed it from Open Recent. "
        : "The folder was moved or deleted. ")
        + "Open it with Open Folder… from its new location.",
      preferredStyle: .alert
    )
    alert.addAction(UIAlertAction(title: "OK", style: .default))
    Self.topViewController()?.present(alert, animated: true)
  }
}

extension LocalProjectController: UIDocumentPickerDelegate {
  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    if let folder = urls.first {
      open(folder)
    }
  }
}
#endif
