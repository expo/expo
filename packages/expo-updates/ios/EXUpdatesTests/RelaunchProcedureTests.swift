//  Copyright (c) 2026 650 Industries, Inc. All rights reserved.

import Testing
import Foundation

@testable import EXUpdates

import EXManifests

@Suite("RelaunchProcedure", .serialized)
class RelaunchProcedureTests {
  var testDatabaseDir: URL
  var db: UpdatesDatabase

  init() throws {
    testDatabaseDir = FileManager.default.temporaryDirectory.appendingPathComponent("RelaunchProcedureTests")

    try? FileManager.default.removeItem(atPath: testDatabaseDir.path)

    if !FileManager.default.fileExists(atPath: testDatabaseDir.path) {
      try FileManager.default.createDirectory(atPath: testDatabaseDir.path, withIntermediateDirectories: true)
    }

    db = UpdatesDatabase()
    try db.databaseQueue.sync {
      try db.openDatabase(inDirectory: testDatabaseDir, logger: UpdatesLogger())
    }
  }

  deinit {
    EmbeddedAppLoader.embeddedManifestInternal = nil
    db.databaseQueue.sync {
      db.closeDatabase()
    }
    try? FileManager.default.removeItem(atPath: testDatabaseDir.path)
  }

  @Test
  func `relaunch adds the embedded update when no stored update matches the manifest filters`() async throws {
    let config = try UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://example.com",
      UpdatesConfig.EXUpdatesConfigScopeKeyKey: "dummyScope",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1",
      UpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey: true
    ])

    // The test bundle has no app.manifest, so set the embedded update directly.
    let embeddedUpdate = Update.update(
      withRawEmbeddedManifest: [
        "id": "0eef8214-4833-4089-9dff-b4138a14f196",
        "commitTime": 1_609_975_977_832,
        "assets": []
      ],
      config: config,
      database: db
    )
    EmbeddedAppLoader.embeddedManifestInternal = embeddedUpdate as? EmbeddedUpdate
    #expect(EmbeddedAppLoader.embeddedManifestInternal != nil)

    // A newer update from another channel. Startup launched it and did not add the embedded update,
    // because the stored update was newer. Then a server response changed the manifest filters.
    let storedUpdate = ExpoUpdatesUpdate.update(
      withExpoUpdatesManifest: ExpoUpdatesManifest(rawManifestJSON: [
        "runtimeVersion": "1",
        "id": "8b3c2e10-4f5a-4a1e-9c77-2b0f1d6a4e21",
        "createdAt": "2026-01-02T00:17:54.797Z",
        "launchAsset": [
          "key": "stored-bundle",
          "url": "https://example.com/index.bundle",
          "contentType": "application/javascript"
        ],
        "assets": [],
        "metadata": ["channel": "preview"]
      ]),
      extensions: [:],
      config: config,
      database: db
    )
    try db.databaseQueue.sync {
      try db.addUpdate(storedUpdate, config: config)
      try db.markUpdateFinished(storedUpdate)
      try db.setManifestFilters(["channel": "production"], withScopeKey: config.scopeKey)
    }

    let selectionPolicy = SelectionPolicyFactory.filterAwarePolicy(
      withRuntimeVersion: "1",
      config: config,
      embeddedUpdateId: embeddedUpdate.updateId
    )

    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      let procedure = RelaunchProcedure(
        database: db,
        config: config,
        selectionPolicy: selectionPolicy,
        controllerQueue: DispatchQueue(label: "RelaunchProcedureTests.controller"),
        updatesDirectory: testDatabaseDir,
        logger: UpdatesLogger(),
        shouldRunReaper: false,
        triggerReloadCommandListenersReason: "RelaunchProcedureTests",
        reloadScreenManager: nil
      ) {
        return nil
      } setLauncher: { _ in
      } requestStartErrorMonitoring: {
      } successBlock: {
      } errorBlock: { _ in
      }

      // The launch itself cannot finish here because the test bundle has no embedded JS bundle, so
      // wait for the procedure to complete and check the database.
      procedure.run(procedureContext: ProcedureContext(
        processStateEventCallback: { _ in },
        getCurrentStateCallback: { .restarting },
        resetStateAfterRestartCallback: {},
        onCompleteCallback: { continuation.resume() }
      ))
    }

    let registeredUpdate = try db.databaseQueue.sync {
      try db.update(withId: embeddedUpdate.updateId, config: config)
    }
    #expect(registeredUpdate != nil)
    #expect(registeredUpdate?.status == .StatusEmbedded)
  }
}
