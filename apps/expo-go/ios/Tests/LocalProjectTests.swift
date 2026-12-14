// Copyright 2015-present 650 Industries. All rights reserved.

import XCTest
@testable import Expo_Go

final class LocalProjectTests: XCTestCase {
  private let root = "/Users/dev/work/app"
  private let expoDependency = #"{ "dependencies": { "expo": "~55.0.0", "react": "19.0.0" } }"#

  private func project(_ files: [String: String], executables: Set<String> = []) -> LocalProject {
    return LocalProject(root: root, fileSystem: FakeFileSystem(files: files, executables: executables))
  }

  private func installedExpo(_ version: String, in directory: String? = nil) -> [String: String] {
    return ["\(directory ?? root)/node_modules/expo/package.json": #"{ "name": "expo", "version": "\#(version)" }"#]
  }

  // MARK: - Folder check

  func testFolderWithoutPackageJSONIsNotAnExpoProject() {
    XCTAssertEqual(project([:]).status(expoGoSDKMajor: 55), .notAnExpoProject(.missingPackageJSON))
  }

  func testUnreadablePackageJSONIsNotAnExpoProject() {
    XCTAssertEqual(
      project(["\(root)/package.json": "{ not json"]).status(expoGoSDKMajor: 55),
      .notAnExpoProject(.invalidPackageJSON)
    )
  }

  func testPackageJSONWithoutExpoIsNotAnExpoProject() {
    let files = ["\(root)/package.json": #"{ "dependencies": { "react": "19.0.0" }, "expo": {} }"#]
    XCTAssertEqual(project(files).status(expoGoSDKMajor: 55), .notAnExpoProject(.missingExpoDependency))
  }

  func testExpoInDevDependenciesMakesAnExpoProject() {
    let files = ["\(root)/package.json": #"{ "devDependencies": { "expo": "^55.0.0" } }"#]
      .merging(installedExpo("55.0.3")) { $1 }
    XCTAssertEqual(project(files).status(expoGoSDKMajor: 55), .ready)
  }

  func testInstalledExpoOfTheSameSDKIsReady() {
    let files = ["\(root)/package.json": expoDependency].merging(installedExpo("55.0.3")) { $1 }
    XCTAssertEqual(project(files).status(expoGoSDKMajor: 55), .ready)
    XCTAssertNil(LocalProjectStatus.ready.failureMessage)
  }

  func testExpoInstalledInAWorkspaceRootIsReady() {
    let files = ["\(root)/package.json": expoDependency].merging(installedExpo("55.0.3", in: "/Users/dev/work")) { $1 }
    XCTAssertEqual(project(files).status(expoGoSDKMajor: 55), .ready)
  }

  func testProjectWithoutInstalledExpoNeedsInstall() {
    let files = [
      "\(root)/package.json": expoDependency,
      "\(root)/yarn.lock": ""
    ]
    XCTAssertEqual(project(files).status(expoGoSDKMajor: 55), .needsInstall(.yarn))
  }

  func testInstalledExpoOfAnotherSDKIsAMismatch() {
    let files = ["\(root)/package.json": expoDependency].merging(installedExpo("55.0.3")) { $1 }
    XCTAssertEqual(project(files).status(expoGoSDKMajor: 59), .sdkMismatch(project: 55, expoGo: 59))
  }

  func testUnknownExpoGoSDKSkipsTheComparison() {
    let files = ["\(root)/package.json": expoDependency].merging(installedExpo("55.0.3")) { $1 }
    XCTAssertEqual(project(files).status(expoGoSDKMajor: nil), .ready)
  }

  func testUnreadableVersionOfInstalledExpoIsAFailure() {
    let path = "\(root)/node_modules/expo/package.json"
    for package in [#"{ "name": "expo" }"#, #"{ "name": "expo", "version": "next" }"#, "{ not json"] {
      let files = ["\(root)/package.json": expoDependency, path: package]
      for expoGoSDKMajor in [55, nil] {
        let message = project(files).status(expoGoSDKMajor: expoGoSDKMajor).failureMessage ?? ""
        XCTAssertTrue(message.contains(path), "\(package), Expo Go SDK \(String(describing: expoGoSDKMajor)): \(message)")
        XCTAssertTrue(message.contains("Install Dependencies"), message)
      }
    }
  }

  func testMessageForAnOlderProjectGivesTheUpgradeCommand() {
    let message = LocalProjectStatus.sdkMismatch(project: 55, expoGo: 59).failureMessage ?? ""
    XCTAssertTrue(message.contains("SDK 55"), message)
    XCTAssertTrue(message.contains("SDK 59"), message)
    XCTAssertTrue(message.contains("`npx expo install expo@^59 --fix`"), message)
  }

  func testMessageForANewerProjectAsksForAMatchingExpoGo() {
    let message = LocalProjectStatus.sdkMismatch(project: 60, expoGo: 59).failureMessage ?? ""
    XCTAssertTrue(message.contains("SDK 60"), message)
    XCTAssertTrue(message.contains("SDK 59"), message)
    XCTAssertFalse(message.contains("npx expo install"), message)
  }

  func testEveryFailureHasAMessage() {
    let failures: [LocalProjectStatus] = [
      .needsInstall(.pnpm),
      .notAnExpoProject(.missingPackageJSON),
      .notAnExpoProject(.invalidPackageJSON),
      .notAnExpoProject(.missingExpoDependency)
    ]
    for failure in failures {
      XCTAssertFalse(failure.failureMessage?.isEmpty ?? true, "\(failure)")
    }
    XCTAssertTrue(LocalProjectStatus.needsInstall(.pnpm).failureMessage?.contains("`pnpm install`") ?? false)
  }

  // MARK: - Package manager

  func testLockfileGivesThePackageManager() {
    let expectations: [(String?, PackageManager)] = [
      ("bun.lock", .bun),
      ("bun.lockb", .bun),
      ("pnpm-lock.yaml", .pnpm),
      ("yarn.lock", .yarn),
      ("package-lock.json", .npm),
      (nil, .npm)
    ]
    for (lockfile, packageManager) in expectations {
      var files = ["\(root)/package.json": expoDependency]
      if let lockfile {
        files["\(root)/\(lockfile)"] = ""
      }
      XCTAssertEqual(project(files).packageManager, packageManager, lockfile ?? "no lockfile")
    }
  }

  func testLockfileInAWorkspaceRootGivesThePackageManager() {
    let files = ["\(root)/package.json": expoDependency, "/Users/dev/work/pnpm-lock.yaml": ""]
    XCTAssertEqual(project(files).packageManager, .pnpm)
  }

  func testInstallCommands() {
    XCTAssertEqual(PackageManager.npm.installCommand, ["npm", "install"])
    XCTAssertEqual(PackageManager.yarn.installCommand, ["yarn", "install"])
    XCTAssertEqual(PackageManager.pnpm.installCommand, ["pnpm", "install"])
    XCTAssertEqual(PackageManager.bun.installCommand, ["bun", "install"])
  }

  // MARK: - Expo CLI command

  func testStartCommandUsesTheCLIOfTheProject() {
    let cli = "\(root)/node_modules/.bin/expo"
    XCTAssertEqual(
      project([cli: ""], executables: [cli]).startCommand(port: 8082),
      [cli, "start", "--go", "--localhost", "--port", "8082"]
    )
  }

  func testStartCommandUsesTheCLIOfTheWorkspace() {
    let cli = "/Users/dev/work/node_modules/.bin/expo"
    XCTAssertEqual(project([cli: ""], executables: [cli]).startCommand(port: 8081).first, cli)
  }

  func testStartCommandFallsBackToNpx() {
    XCTAssertEqual(
      project([:]).startCommand(port: 8081),
      ["npx", "expo", "start", "--go", "--localhost", "--port", "8081"]
    )
  }

  // MARK: - Same folder

  func testSameFolderIgnoresATrailingSlashAndDots() {
    XCTAssertTrue(LocalProject.isSameFolder(root, "\(root)/", resolvingSymlinks: { $0 }))
    XCTAssertTrue(LocalProject.isSameFolder(root, "/Users/dev/work/./other/../app", resolvingSymlinks: { $0 }))
  }

  func testSameFolderResolvesSymlinks() {
    let realPaths = ["/tmp/app": "/private/tmp/app"]
    XCTAssertTrue(LocalProject.isSameFolder("/tmp/app", "/private/tmp/app/", resolvingSymlinks: { realPaths[$0] ?? $0 }))
  }

  func testOtherFoldersAreNotTheSame() {
    for path in ["\(root)2", "/Users/dev/work", "\(root)/app"] {
      XCTAssertFalse(LocalProject.isSameFolder(root, path, resolvingSymlinks: { $0 }), path)
    }
  }

  // MARK: - PATH of the login shell

  func testShellPathIsTheTextBetweenTheMarkers() {
    let output = "[oh-my-zsh] Insecure completion-dependent directories detected:\n"
      + "\(NodeSearchPath.beginMarker)/opt/homebrew/bin:/usr/bin\(NodeSearchPath.endMarker)\nlogout\n"
    XCTAssertEqual(NodeSearchPath.shellPath(fromOutput: output), "/opt/homebrew/bin:/usr/bin")
  }

  func testShellOutputWithoutMarkersHasNoPath() {
    XCTAssertNil(NodeSearchPath.shellPath(fromOutput: "zsh: command not found: printf\n"))
    XCTAssertNil(NodeSearchPath.shellPath(fromOutput: "\(NodeSearchPath.beginMarker)/usr/bin"))
    XCTAssertNil(NodeSearchPath.shellPath(fromOutput: "\(NodeSearchPath.beginMarker)\(NodeSearchPath.endMarker)"))
  }

  func testSearchPathPutsTheShellPathFirstAndAddsTheFallbacks() {
    let searchPath = NodeSearchPath.searchPath(
      shellPath: "/Users/dev/.volta/bin:/usr/bin:/bin",
      home: "/Users/dev",
      xdgDataHome: nil,
      fileSystem: FakeFileSystem()
    )
    XCTAssertEqual(searchPath.components(separatedBy: ":"), [
      "/Users/dev/.volta/bin",
      "/usr/bin",
      "/bin",
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/Users/dev/.local/share/mise/shims",
      "/Users/dev/.asdf/shims",
      "/Users/dev/Library/Application Support/fnm/aliases/default/bin",
      "/Users/dev/.fnm/aliases/default/bin",
      "/usr/sbin",
      "/sbin"
    ])
  }

  func testSearchPathWithoutAShellPathUsesTheNewestNvmNode() {
    let fileSystem = FakeFileSystem(directories: [
      "/Users/dev/.nvm/versions/node": ["v9.11.2", "v20.9.0", ".DS_Store", "v20.11.1", "v18.19.0"]
    ])
    let searchPath = NodeSearchPath.searchPath(shellPath: nil, home: "/Users/dev", xdgDataHome: nil, fileSystem: fileSystem)
    XCTAssertEqual(searchPath.components(separatedBy: ":"), [
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/Users/dev/.volta/bin",
      "/Users/dev/.local/share/mise/shims",
      "/Users/dev/.asdf/shims",
      "/Users/dev/Library/Application Support/fnm/aliases/default/bin",
      "/Users/dev/.fnm/aliases/default/bin",
      "/Users/dev/.nvm/versions/node/v20.11.1/bin",
      "/usr/bin",
      "/bin",
      "/usr/sbin",
      "/sbin"
    ])
  }

  func testSearchPathAddsTheFnmFolderOfXDGDataHomeFirst() {
    let searchPath = NodeSearchPath.searchPath(
      shellPath: nil,
      home: "/Users/dev",
      xdgDataHome: "/Users/dev/.data",
      fileSystem: FakeFileSystem()
    )
    XCTAssertEqual(searchPath.components(separatedBy: ":").filter { $0.contains("fnm") }, [
      "/Users/dev/.data/fnm/aliases/default/bin",
      "/Users/dev/Library/Application Support/fnm/aliases/default/bin",
      "/Users/dev/.fnm/aliases/default/bin"
    ])
  }

  func testExecutableIsTheFirstOneInTheSearchPath() {
    let fileSystem = FakeFileSystem(executables: ["/usr/local/bin/node", "/opt/homebrew/bin/node", "/usr/local/bin/npx"])
    let searchPath = "/Users/dev/.volta/bin::/opt/homebrew/bin:/usr/local/bin"
    XCTAssertEqual(
      NodeSearchPath.executable(named: "node", inSearchPath: searchPath, fileSystem: fileSystem),
      "/opt/homebrew/bin/node"
    )
    XCTAssertEqual(
      NodeSearchPath.executable(named: "npx", inSearchPath: searchPath, fileSystem: fileSystem),
      "/usr/local/bin/npx"
    )
    XCTAssertNil(NodeSearchPath.executable(named: "bun", inSearchPath: searchPath, fileSystem: fileSystem))
  }

  // MARK: - Output lines

  private func bytes(_ text: String) -> ArraySlice<UInt8> {
    return ArraySlice(text.utf8)
  }

  func testOutputSplitsIntoLinesAcrossReads() {
    var buffer = LineBuffer()
    XCTAssertEqual(buffer.append(bytes("a\nb")), ["a"])
    XCTAssertEqual(buffer.append(bytes("c\n\nd")), ["bc", ""])
    XCTAssertEqual(buffer.flush(), "d")
    XCTAssertNil(buffer.flush())
  }

  func testLongLineEndsAtTheMaximumLength() {
    let maximum = LineBuffer.maximumLineLength
    var buffer = LineBuffer()
    XCTAssertEqual(buffer.append(bytes(String(repeating: "a", count: maximum))), [])
    XCTAssertEqual(buffer.append(bytes("bc\n")), [String(repeating: "a", count: maximum), "bc"])
    XCTAssertEqual(
      buffer.append(bytes(String(repeating: "d", count: 2 * maximum + 1) + "\n")),
      [String(repeating: "d", count: maximum), String(repeating: "d", count: maximum), "d"]
    )
    XCTAssertNil(buffer.flush())
  }

  func testLongLineEndsBeforeACharacterThatDoesNotFit() {
    let maximum = LineBuffer.maximumLineLength
    var buffer = LineBuffer()
    XCTAssertEqual(buffer.append(bytes(String(repeating: "a", count: maximum - 1) + "é")), [String(repeating: "a", count: maximum - 1)])
    XCTAssertEqual(buffer.flush(), "é")
  }

  // MARK: - Expo CLI output

  func testPortInUseErrorGivesThePort() {
    let line = "CommandError: Port 8081 is unavailable and 'npx expo' is running in non-interactive mode, "
      + "so it can't prompt to use another port."
    XCTAssertEqual(DevServerLog.portInUse(in: line), 8081)
  }

  func testOtherLinesHaveNoPortInUse() {
    XCTAssertNil(DevServerLog.portInUse(in: "Starting Metro Bundler"))
    XCTAssertNil(DevServerLog.portInUse(in: "› Port 8081 is being used by another process"))
  }

  func testPlainTextHasNoColorsAndNoCursorMoves() {
    let error = "\u{1B}[31mError:\u{1B}[39m Unable to resolve module \u{1B}[1m./missing\u{1B}[22m"
    XCTAssertEqual(DevServerLog.plainText(of: error), "Error: Unable to resolve module ./missing")
    XCTAssertEqual(DevServerLog.plainText(of: "\u{1B}[2K\u{1B}[1G\u{1B}[?25lBundling"), "Bundling")
  }

  func testPlainTextKeepsTheTextOfALink() {
    let endedByBell = "\u{1B}]8;;https://docs.expo.dev\u{07}Learn more\u{1B}]8;;\u{07}"
    let endedByStringTerminator = "\u{1B}]8;;https://docs.expo.dev\u{1B}\\Learn more\u{1B}]8;;\u{1B}\\"
    XCTAssertEqual(DevServerLog.plainText(of: endedByBell), "Learn more")
    XCTAssertEqual(DevServerLog.plainText(of: endedByStringTerminator), "Learn more")
  }

  func testPlainTextHasNoOtherEscapeSequences() {
    XCTAssertEqual(DevServerLog.plainText(of: "\u{1B}(B\u{1B}7saved\u{1B}8\u{1B}"), "saved")
  }

  func testPlainTextKeepsALineWithoutEscapeSequences() {
    let line = "› Metro waiting on exp://127.0.0.1:8081 [100%] (~/work/app)"
    XCTAssertEqual(DevServerLog.plainText(of: line), line)
  }

  // MARK: - Local dev server

  func testFirstFreePortStartsAt8081() {
    XCTAssertEqual(LocalDevServer.firstFreePort(isFree: { $0 >= 8083 }), 8083)
    XCTAssertEqual(LocalDevServer.firstFreePort(from: 8084, isFree: { _ in true }), 8084)
  }

  func testNoFreePortWithinTheLimit() {
    XCTAssertNil(LocalDevServer.firstFreePort(limit: 3, isFree: { $0 > 8083 }))
  }

  func testFreePreferredPortWins() {
    XCTAssertEqual(LocalDevServer.firstFreePort(preferring: 8083, isFree: { _ in true }), 8083)
  }

  func testTakenPreferredPortFallsBackToTheFirstFreePort() {
    XCTAssertEqual(LocalDevServer.firstFreePort(preferring: 8081, isFree: { $0 != 8081 }), 8082)
    XCTAssertEqual(LocalDevServer.firstFreePort(preferring: 8085, isFree: { $0 >= 8082 && $0 != 8085 }), 8082)
  }

  func testRunningStatusNeedsTheBodyAndTheSameProjectRoot() {
    let root = "/Users/dev/My Apps/app"
    let header = "/Users/dev/My%20Apps/app"
    XCTAssertTrue(LocalDevServer.isRunning(
      statusBody: "packager-status:running",
      projectRootHeader: header,
      projectRoot: root,
      resolvingSymlinks: { $0 }
    ))
    XCTAssertFalse(LocalDevServer.isRunning(
      statusBody: "packager-status:running",
      projectRootHeader: "/Users/dev/other",
      projectRoot: root,
      resolvingSymlinks: { $0 }
    ))
    XCTAssertFalse(LocalDevServer.isRunning(
      statusBody: "packager-status:running",
      projectRootHeader: nil,
      projectRoot: root,
      resolvingSymlinks: { $0 }
    ))
    XCTAssertFalse(LocalDevServer.isRunning(
      statusBody: "Cannot GET /status",
      projectRootHeader: header,
      projectRoot: root,
      resolvingSymlinks: { $0 }
    ))
  }

  func testRunningStatusComparesProjectRootsWithoutSymlinks() {
    let realPaths = ["/tmp/app": "/private/tmp/app"]
    XCTAssertTrue(LocalDevServer.isRunning(
      statusBody: "packager-status:running",
      projectRootHeader: "/private/tmp/app",
      projectRoot: "/tmp/app",
      resolvingSymlinks: { realPaths[$0] ?? $0 }
    ))
  }

  func testURLOfTheRunningServerIsOwned() {
    for url in ["exp://127.0.0.1:8081", "http://127.0.0.1:8081/index.exp"] {
      XCTAssertTrue(LocalDevServer.isOwnedLocalServer(URL(string: url)!, runningPort: 8081), url)
    }
  }

  func testOtherURLsAreNotOwned() {
    let urls = [
      "exp://localhost:8081",
      "exp://[::1]:8081",
      "exp://192.168.1.20:8081",
      "exp://127.0.0.1:8082",
      "exp://127.0.0.1",
      "exp://u.expo.dev:8081"
    ]
    for url in urls {
      XCTAssertFalse(LocalDevServer.isOwnedLocalServer(URL(string: url)!, runningPort: 8081), url)
    }
    XCTAssertFalse(LocalDevServer.isOwnedLocalServer(URL(string: "exp://127.0.0.1:8081")!, runningPort: nil))
  }

  func testURLsWithOtherSchemesAreNotOwned() {
    for url in ["https://127.0.0.1:8081/index.exp", "exps://127.0.0.1:8081"] {
      XCTAssertFalse(LocalDevServer.isOwnedLocalServer(URL(string: url)!, runningPort: 8081), url)
    }
  }
}

private struct FakeFileSystem: LocalProjectFileSystem {
  var files: [String: String] = [:]
  var executables: Set<String> = []
  var directories: [String: [String]] = [:]

  func contents(atPath path: String) -> Data? {
    return files[path].map { Data($0.utf8) }
  }

  func fileExists(atPath path: String) -> Bool {
    return files[path] != nil || executables.contains(path) || directories[path] != nil
  }

  func isExecutableFile(atPath path: String) -> Bool {
    return executables.contains(path)
  }

  func contentsOfDirectory(atPath path: String) throws -> [String] {
    guard let entries = directories[path] else {
      throw CocoaError(.fileReadNoSuchFile)
    }
    return entries
  }
}
