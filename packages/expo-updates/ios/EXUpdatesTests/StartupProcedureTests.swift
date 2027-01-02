//  Copyright (c) 2026 650 Industries, Inc. All rights reserved.

import Foundation
import Network
import Testing

@testable import EXUpdates

// `StartupProcedure` creates its own URLSession, so the test answers over a real loopback connection.
private final class RollBackDirectiveServer {
  private let listener: NWListener
  private let queue = DispatchQueue(label: "StartupProcedureTests.server")

  init() throws {
    let parameters = NWParameters.tcp
    parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    listener = try NWListener(using: parameters)
  }

  func start() async throws -> URL {
    listener.newConnectionHandler = { [queue] connection in
      connection.start(queue: queue)
      connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { _, _, _, _ in
        connection.send(content: Self.response, contentContext: .finalMessage, completion: .contentProcessed { _ in })
      }
    }
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      listener.stateUpdateHandler = { [listener] state in
        switch state {
        case .ready:
          listener.stateUpdateHandler = nil
          continuation.resume()
        case .failed(let error):
          listener.stateUpdateHandler = nil
          continuation.resume(throwing: error)
        default:
          break
        }
      }
      listener.start(queue: queue)
    }
    let port = try #require(listener.port)
    return try #require(URL(string: "http://127.0.0.1:\(port.rawValue)/manifest"))
  }

  func stop() {
    listener.cancel()
  }

  private static var response: Data {
    let body = [
      "--boundary",
      "Content-Type: application/json",
      "Content-Disposition: form-data; name=\"directive\"",
      "",
      #"{"type":"rollBackToEmbedded","parameters":{"commitTime":"2026-03-01T00:00:00.000Z"}}"#,
      "--boundary--",
      "",
    ].joined(separator: "\r\n")
    let head = [
      "HTTP/1.1 200 OK",
      "Content-Type: multipart/mixed; boundary=boundary",
      "Content-Length: \(body.utf8.count)",
      "Expo-Protocol-Version: 1",
      "Connection: close",
      "",
      "",
    ].joined(separator: "\r\n")
    return Data((head + body).utf8)
  }
}

private final class LaunchedUpdateLauncher: AppLauncher {
  let launchedUpdate: Update?
  let launchAssetUrl: URL? = nil
  let assetFilesMap: [String: String]? = nil

  init(launchedUpdate: Update) {
    self.launchedUpdate = launchedUpdate
  }

  func isUsingEmbeddedAssets() -> Bool {
    false
  }
}

@Suite("StartupProcedure", .serialized)
class StartupProcedureTests {
  private let testDatabaseDir: URL
  private let db = UpdatesDatabase()

  init() throws {
    testDatabaseDir = FileManager.default.temporaryDirectory.appendingPathComponent("StartupProcedureTests-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: testDatabaseDir, withIntermediateDirectories: true)
    try db.databaseQueue.sync {
      try db.openDatabase(inDirectory: testDatabaseDir, logger: UpdatesLogger())
    }
  }

  deinit {
    EmbeddedAppLoader.embeddedManifestInternal = nil
    db.databaseQueue.sync {
      db.closeDatabase()
    }
    try? FileManager.default.removeItem(at: testDatabaseDir)
  }

  @Test
  func `error recovery applies a roll back to embedded directive`() async throws {
    let server = try RollBackDirectiveServer()
    defer { server.stop() }
    let updateUrl = try await server.start()
    let config = try UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: updateUrl.absoluteString,
      UpdatesConfig.EXUpdatesConfigScopeKeyKey: "dummyScope",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
    ])
    let embeddedUpdate = update(id: "0eef8214-4833-4089-9dff-b4138a14f196", commitTime: "2026-01-01T00:00:00Z", config: config)
    let launchedUpdate = update(id: "0eef8214-4833-4089-9dff-b4138a14f197", commitTime: "2026-02-01T00:00:00Z", config: config)
    EmbeddedAppLoader.embeddedManifestInternal = embeddedUpdate

    let controllerQueue = DispatchQueue(label: "StartupProcedureTests.controller")
    let procedure = StartupProcedure(
      database: db,
      config: config,
      selectionPolicy: SelectionPolicyFactory.filterAwarePolicy(withRuntimeVersion: "1", config: config),
      controllerQueue: controllerQueue,
      updatesDirectory: testDatabaseDir,
      logger: UpdatesLogger()
    )
    procedure.setLauncher(LaunchedUpdateLauncher(launchedUpdate: launchedUpdate))

    controllerQueue.sync {
      procedure.loadRemoteUpdate()
    }
    let deadline = Date().addingTimeInterval(10)
    while controllerQueue.sync(execute: { procedure.remoteLoadStatus }) == .Loading && Date() < deadline {
      try await Task.sleep(nanoseconds: 20_000_000)
    }

    #expect(controllerQueue.sync { procedure.remoteLoadStatus } == .NewUpdateLoaded)
    let storedUpdate = try db.databaseQueue.sync {
      try db.update(withId: embeddedUpdate.updateId, config: config)
    }
    #expect(storedUpdate?.commitTime == date("2026-03-01T00:00:00Z"))
  }

  private func update(id: String, commitTime: String, config: UpdatesConfig) -> EmbeddedUpdate {
    Update.update(
      withRawEmbeddedManifest: ["id": id, "commitTime": Int(date(commitTime).timeIntervalSince1970 * 1000), "assets": []],
      config: config,
      database: db
    )
  }

  private func date(_ string: String) -> Date {
    ISO8601DateFormatter().date(from: string)!
  }
}
