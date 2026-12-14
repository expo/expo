// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation

/// The file system calls that the folder check and the Node.js lookup make. `FileManager` has them,
/// and the tests give them from memory. Paths are absolute.
protocol LocalProjectFileSystem {
  func contents(atPath path: String) -> Data?
  func fileExists(atPath path: String) -> Bool
  func isExecutableFile(atPath path: String) -> Bool
  func contentsOfDirectory(atPath path: String) throws -> [String]
}

extension FileManager: LocalProjectFileSystem {}

enum PackageManager: String {
  case npm
  case yarn
  case pnpm
  case bun

  var installCommand: [String] {
    return [rawValue, "install"]
  }

  /// The lockfiles in the order they are looked for. A folder can have more than one.
  fileprivate static let lockfiles: [(name: String, packageManager: PackageManager)] = [
    ("bun.lock", .bun),
    ("bun.lockb", .bun),
    ("pnpm-lock.yaml", .pnpm),
    ("yarn.lock", .yarn),
    ("package-lock.json", .npm)
  ]
}

/// Whether Expo Go can start the dev server of a folder, or why not.
enum LocalProjectStatus: Equatable {
  enum NotAnExpoProjectReason {
    case missingPackageJSON
    case invalidPackageJSON
    case missingExpoDependency
  }

  case ready
  case needsInstall(PackageManager)
  /// `path` is the package.json file of the installed `expo` package.
  case unreadableSDKVersion(path: String)
  case sdkMismatch(project: Int, expoGo: Int)
  case notAnExpoProject(NotAnExpoProjectReason)

  /// What failed, why, and what to do next. `nil` when the folder is ready.
  var failureMessage: String? {
    switch self {
    case .ready:
      return nil
    case .needsInstall(let packageManager):
      let command = packageManager.installCommand.joined(separator: " ")
      return "The dependencies of this project are not installed, so Expo Go cannot start it. "
        + "Click Install Dependencies to run `\(command)` in the project folder."
    case .unreadableSDKVersion(let path):
      return "Expo Go cannot read the SDK version of this project: \(path) has no valid `version` field. "
        + "The installed `expo` package may be damaged. Delete the `node_modules` folder that holds this file, "
        + "then click Install Dependencies."
    case .sdkMismatch(let project, let expoGo) where project < expoGo:
      return "This project uses SDK \(project). This version of Expo Go runs SDK \(expoGo). Upgrade the project with "
        + "`npx expo install expo@^\(expoGo) --fix`, or open it with a matching Expo Go."
    case .sdkMismatch(let project, let expoGo):
      return "This project uses SDK \(project). This version of Expo Go runs SDK \(expoGo). "
        + "Open the project with an Expo Go that runs SDK \(project)."
    case .notAnExpoProject(.missingPackageJSON):
      return "This folder has no package.json file, so it is not an Expo project. "
        + "Open the folder that holds the package.json file of your app."
    case .notAnExpoProject(.invalidPackageJSON):
      return "Expo Go cannot read the package.json file of this folder, because it is not valid JSON. "
        + "Fix the file, then open the folder again."
    case .notAnExpoProject(.missingExpoDependency):
      return "This folder is not an Expo project: its package.json file does not list `expo` in its dependencies. "
        + "Open the folder of an Expo app."
    }
  }
}

/// A folder on this Mac that holds an Expo app. Node.js looks for packages in the folder and then in
/// each parent folder, so a project in a workspace finds what the workspace root installed.
struct LocalProject {
  let root: String
  let fileSystem: LocalProjectFileSystem

  func status(expoGoSDKMajor: Int?) -> LocalProjectStatus {
    guard let packageJSON = fileSystem.contents(atPath: (root as NSString).appendingPathComponent("package.json")) else {
      return .notAnExpoProject(.missingPackageJSON)
    }
    guard let manifest = (try? JSONSerialization.jsonObject(with: packageJSON)) as? [String: Any] else {
      return .notAnExpoProject(.invalidPackageJSON)
    }
    let declaresExpo = ["dependencies", "devDependencies"].contains {
      (manifest[$0] as? [String: Any])?["expo"] != nil
    }
    guard declaresExpo else {
      return .notAnExpoProject(.missingExpoDependency)
    }
    guard let installedExpo = paths(of: "node_modules/expo/package.json").first(where: fileSystem.fileExists) else {
      return .needsInstall(packageManager)
    }
    guard let projectSDKMajor = Self.majorVersion(ofPackageAt: installedExpo, in: fileSystem) else {
      return .unreadableSDKVersion(path: installedExpo)
    }
    if let expoGoSDKMajor, projectSDKMajor != expoGoSDKMajor {
      return .sdkMismatch(project: projectSDKMajor, expoGo: expoGoSDKMajor)
    }
    return .ready
  }

  /// From the lockfile nearest to the project. Without a lockfile, npm.
  var packageManager: PackageManager {
    for directory in directories {
      let lockfile = PackageManager.lockfiles.first {
        fileSystem.fileExists(atPath: (directory as NSString).appendingPathComponent($0.name))
      }
      if let lockfile {
        return lockfile.packageManager
      }
    }
    return .npm
  }

  /// Starts Expo CLI for Expo Go on this Mac only. Without a CLI in the project or a parent folder,
  /// `npx expo` finds or downloads one.
  func startCommand(port: Int) -> [String] {
    let cli = paths(of: "node_modules/.bin/expo").first(where: fileSystem.isExecutableFile)
    return (cli.map { [$0] } ?? ["npx", "expo"]) + ["start", "--go", "--localhost", "--port", "\(port)"]
  }

  /// Whether two paths lead to the same folder once symlinks, `.`, `..` and a trailing slash are resolved.
  static func isSameFolder(_ path: String, _ otherPath: String, resolvingSymlinks: (String) -> String) -> Bool {
    func standardized(_ path: String) -> String {
      return URL(fileURLWithPath: resolvingSymlinks(path), isDirectory: true).standardizedFileURL.path
    }
    return standardized(path) == standardized(otherPath)
  }

  /// The project folder and its parent folders, nearest first.
  private var directories: [String] {
    var directories: [String] = []
    var directory = root
    while !directory.isEmpty {
      directories.append(directory)
      if directory == "/" {
        break
      }
      directory = (directory as NSString).deletingLastPathComponent
    }
    return directories
  }

  private func paths(of relativePath: String) -> [String] {
    return directories.map { ($0 as NSString).appendingPathComponent(relativePath) }
  }

  private static func majorVersion(ofPackageAt path: String, in fileSystem: LocalProjectFileSystem) -> Int? {
    guard
      let data = fileSystem.contents(atPath: path),
      let package = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
      let version = package["version"] as? String
    else {
      return nil
    }
    return Int(version.prefix { $0 != "." })
  }
}

/// The folders in which to look for Node.js and the package managers. An app that starts from the
/// Finder or the Dock gets the PATH of launchd, which has none of the folders that Node.js installers
/// use, so Expo Go asks the user's login shell for its PATH and adds the usual install folders.
enum NodeSearchPath {
  static let beginMarker = "__EXPO_GO_PATH_BEGIN__"
  static let endMarker = "__EXPO_GO_PATH_END__"

  /// For `$SHELL -ilc`. Shell startup files can print text of their own, so markers surround the PATH.
  static let shellCommand = #"printf "\#(beginMarker)%s\#(endMarker)" "$PATH""#

  private static let systemDirectories = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]

  static func shellPath(fromOutput output: String) -> String? {
    guard
      let begin = output.range(of: beginMarker),
      let end = output.range(of: endMarker, range: begin.upperBound..<output.endIndex)
    else {
      return nil
    }
    let path = String(output[begin.upperBound..<end.lowerBound])
    return path.isEmpty ? nil : path
  }

  /// The shell's PATH first, so that the Node.js the user runs in Terminal wins. Then the install
  /// folders of Homebrew, Volta, mise, asdf, fnm and nvm, then the system folders.
  static func searchPath(
    shellPath: String?,
    home: String,
    xdgDataHome: String?,
    fileSystem: LocalProjectFileSystem
  ) -> String {
    let shellDirectories = shellPath?.components(separatedBy: ":") ?? []
    var directories: [String] = []
    let fallbacks = fallbackDirectories(home: home, xdgDataHome: xdgDataHome, fileSystem: fileSystem)
    for directory in shellDirectories + fallbacks + systemDirectories
    where !directory.isEmpty && !directories.contains(directory) {
      directories.append(directory)
    }
    return directories.joined(separator: ":")
  }

  static func executable(named name: String, inSearchPath searchPath: String, fileSystem: LocalProjectFileSystem) -> String? {
    return searchPath
      .components(separatedBy: ":")
      .filter { !$0.isEmpty }
      .map { "\($0)/\(name)" }
      .first { fileSystem.isExecutableFile(atPath: $0) }
  }

  private static func fallbackDirectories(
    home: String,
    xdgDataHome: String?,
    fileSystem: LocalProjectFileSystem
  ) -> [String] {
    var directories = [
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "\(home)/.volta/bin",
      "\(home)/.local/share/mise/shims",
      "\(home)/.asdf/shims"
    ]
    // fnm keeps its data in `XDG_DATA_HOME` when it is set, else in Application Support. Old versions
    // of fnm used `~/.fnm`.
    let fnmFolders = [xdgDataHome.map { "\($0)/fnm" }, "\(home)/Library/Application Support/fnm", "\(home)/.fnm"]
    directories += fnmFolders.compactMap { $0 }.map { "\($0)/aliases/default/bin" }
    let nvmVersions = "\(home)/.nvm/versions/node"
    if let newest = newestVersion(in: (try? fileSystem.contentsOfDirectory(atPath: nvmVersions)) ?? []) {
      directories.append("\(nvmVersions)/\(newest)/bin")
    }
    return directories
  }

  /// The highest of folder names such as `v20.11.1`.
  private static func newestVersion(in names: [String]) -> String? {
    let versions = names.compactMap { name -> (name: String, numbers: [Int])? in
      guard name.hasPrefix("v") else {
        return nil
      }
      let numbers = name.dropFirst().split(separator: ".").map { Int($0) }
      guard numbers.count == 3, !numbers.contains(nil) else {
        return nil
      }
      return (name, numbers.compactMap { $0 })
    }
    return versions.max { $0.numbers.lexicographicallyPrecedes($1.numbers) }?.name
  }
}

/// Splits the output of a command into lines. A line ends at a newline, or after `maximumLineLength`
/// bytes, so that output without newlines does not fill the memory.
struct LineBuffer {
  static let maximumLineLength = 64 * 1024

  private var pending: [UInt8] = []

  /// Adds output, and gives the lines that it ends.
  mutating func append(_ output: ArraySlice<UInt8>) -> [String] {
    var lines: [String] = []
    var rest = output
    while let newline = rest.firstIndex(of: UInt8(ascii: "\n")) {
      addToLine(rest[..<newline], endingLongLinesIn: &lines)
      lines.append(String(decoding: pending, as: UTF8.self))
      pending.removeAll(keepingCapacity: true)
      rest = rest[(newline + 1)...]
    }
    addToLine(rest, endingLongLinesIn: &lines)
    return lines
  }

  /// The text after the last newline, at the end of the output.
  mutating func flush() -> String? {
    defer { pending.removeAll() }
    return pending.isEmpty ? nil : String(decoding: pending, as: UTF8.self)
  }

  private mutating func addToLine(_ bytes: ArraySlice<UInt8>, endingLongLinesIn lines: inout [String]) {
    pending += bytes
    while pending.count > Self.maximumLineLength {
      var end = Self.maximumLineLength
      // Not inside a character: a UTF-8 character has up to 3 continuation bytes, 0b10xxxxxx.
      while end > Self.maximumLineLength - 3, pending[end] & 0xC0 == 0x80 {
        end -= 1
      }
      lines.append(String(decoding: pending[..<end], as: UTF8.self))
      pending.removeFirst(end)
    }
  }
}

/// The lines that Expo CLI prints when it runs without a terminal.
enum DevServerLog {
  private static let portInUsePattern = try! NSRegularExpression(pattern: #"\bPort (\d+) is unavailable\b"#)

  /// The port that Expo CLI names when it quits because another process has the port.
  static func portInUse(in line: String) -> Int? {
    guard
      let match = portInUsePattern.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
      let range = Range(match.range(at: 1), in: line)
    else {
      return nil
    }
    return Int(line[range])
  }

  // ECMA-48: a control sequence (colors, cursor moves), an operating system command ended by BEL or
  // ST (links), or any other escape sequence. A lone ESC goes too.
  private static let escapeSequencePattern = try! NSRegularExpression(
    pattern: #"\x{1B}(?:\[[0-?]*[ -/]*[@-~]|\][^\x{07}\x{1B}]*(?:\x{07}|\x{1B}\\)|[ -/]*[0-~]?)"#
  )

  /// The line without ANSI escape sequences. Expo Go asks for no colors, but some tools print
  /// them anyway.
  static func plainText(of line: String) -> String {
    return escapeSequencePattern.stringByReplacingMatches(
      in: line,
      range: NSRange(line.startIndex..., in: line),
      withTemplate: ""
    )
  }
}

/// A dev server that Expo Go started on this Mac.
enum LocalDevServer {
  static let firstPort = 8081
  /// The only host at which Expo Go opens the server.
  static let host = "127.0.0.1"

  /// The preferred port when it is free, else the first free port from `port`.
  static func firstFreePort(
    preferring preferredPort: Int? = nil,
    from port: Int = firstPort,
    limit: Int = 100,
    isFree: (Int) -> Bool
  ) -> Int? {
    if let preferredPort, isFree(preferredPort) {
      return preferredPort
    }
    return (port..<(port + limit)).first(where: isFree)
  }

  /// Whether `/status` comes from Metro, and from Metro of this project, not from a server that
  /// another project started on the same port.
  static func isRunning(
    statusBody: String?,
    projectRootHeader: String?,
    projectRoot: String,
    resolvingSymlinks: (String) -> String
  ) -> Bool {
    // Expo CLI encodes the header with `encodeURI`.
    guard
      statusBody == "packager-status:running",
      let serverRoot = projectRootHeader?.removingPercentEncoding
    else {
      return false
    }
    return resolvingSymlinks(serverRoot) == resolvingSymlinks(projectRoot)
  }

  /// Whether a URL leads to the dev server that Expo Go started and that still runs. Metro serves no
  /// TLS, so only `exp` and `http` URLs lead to it. This trusts the port, not the process: when Metro
  /// listens on all addresses, another process on this Mac can bind `127.0.0.1` at the same port and
  /// answer in its place.
  static func isOwnedLocalServer(_ url: URL, runningPort: Int?) -> Bool {
    guard let runningPort, let scheme = url.scheme, ["exp", "http"].contains(scheme) else {
      return false
    }
    return url.host == host && url.port == runningPort
  }
}
