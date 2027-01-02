//  Copyright (c) 2023 650 Industries, Inc. All rights reserved.

import Testing

@testable import EXUpdates

import EXManifests

class TestStateChangeEventManager: UpdatesEventManager {
  var lastContext: UpdatesStateContext? = nil
  var sendCount = 0

  func setObserver(_ observer: any EXUpdates.UpdatesEventManagerObserver) {}
  func removeObserver(_ observer: any EXUpdates.UpdatesEventManagerObserver) {}

  func sendStateMachineContextEvent(context: EXUpdates.UpdatesStateContext) {
    lastContext = context
    sendCount += 1
  }
}

@Suite("UpdatesStateMachine")
struct UpdatesStateMachineTests {
  @Test
  func `instantiates`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))
    #expect(machine.getStateForTesting() == .idle)
  }

  @Test
  func `sequence numbers`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))
    #expect(machine.getStateForTesting() == .idle)

    #expect(machine.context.sequenceNumber == 0)

    machine.processEventForTesting(.startStartup)
    machine.processEventForTesting(.check)
    machine.processEventForTesting(.checkCompleteUnavailable)
    machine.processEventForTesting(.endStartup)

    #expect(machine.context.sequenceNumber == 4)
  }

  @Test
  func `download times are in milliseconds in JSON`() throws {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.download)
    machine.processEventForTesting(.downloadCompleteWithUpdate(manifest: ["id": "00000000-0000-0000-0000-000000000000"]))

    let context = machine.context
    let startTime = try #require(context.downloadStartTime)
    let finishTime = try #require(context.downloadFinishTime)
    let json = context.json
    #expect(json["downloadStartTime"] as? Int == Int(floor(startTime.timeIntervalSince1970 * 1000)))
    #expect(json["downloadFinishTime"] as? Int == Int(floor(finishTime.timeIntervalSince1970 * 1000)))
  }

  @Test
  func `restart`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))
    #expect(machine.getStateForTesting() == .idle)

    #expect(machine.context.isRestarting == false)
    machine.processEventForTesting(.restart)
    #expect(machine.context.isRestarting == true)
    #expect(machine.context.sequenceNumber == 1)

    machine.resetAndIncrementRestartCountForTesting()
    #expect(machine.context.restartCount == 1)
    #expect(machine.context.isRestarting == false)
    #expect(machine.context.sequenceNumber == 2)
  }

  @Test
  func `failed relaunch leaves state machine idle with pending update intact`() async throws {
    let tempDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("RelaunchProcedureTests-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
    let logger = UpdatesLogger()
    let database = UpdatesDatabase()
    try database.databaseQueue.sync {
      try database.openDatabase(inDirectory: tempDir, logger: logger)
    }
    defer {
      database.databaseQueue.sync {
        database.closeDatabase()
      }
      try? FileManager.default.removeItem(at: tempDir)
    }

    let config = try UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://example.com",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1.0",
      UpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey: false
    ])
    let eventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(
      logger: logger,
      eventManager: eventManager,
      validUpdatesStateValues: Set(UpdatesStateValue.allCases)
    )
    machine.processEventForTesting(.download)
    machine.processEventForTesting(.downloadCompleteWithUpdate(manifest: ["id": "00000000-0000-0000-0000-000000000000"]))
    #expect(machine.context.isUpdatePending == true)

    let failed: Bool = await withCheckedContinuation { continuation in
      let procedure = RelaunchProcedure(
        database: database,
        config: config,
        selectionPolicy: SelectionPolicyFactory.filterAwarePolicy(withRuntimeVersion: "1.0", config: config),
        controllerQueue: DispatchQueue(label: "expo.updates.relaunch.test"),
        updatesDirectory: tempDir,
        logger: logger,
        shouldRunReaper: false,
        triggerReloadCommandListenersReason: "test",
        reloadScreenManager: nil,
        getLaunchedUpdate: { nil },
        setLauncher: { _ in },
        requestStartErrorMonitoring: {},
        successBlock: {
          continuation.resume(returning: false)
        },
        errorBlock: { _ in
          continuation.resume(returning: true)
        }
      )
      machine.queueExecution(stateMachineProcedure: procedure)
    }

    #expect(failed == true)
    #expect(machine.getStateForTesting() == .idle)
    #expect(machine.context.isRestarting == false)
    #expect(machine.context.restartCount == 0)
    #expect(machine.context.isUpdatePending == true)

    machine.processEventForTesting(.check)
    #expect(machine.getStateForTesting() == .checking)
  }

  @Test
  func `fetch update procedure reads launchedUpdate when run instead of at init`() async throws {
    let tempDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("FetchUpdateProcedureTests-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
    let logger = UpdatesLogger()
    let database = UpdatesDatabase()
    try database.databaseQueue.sync {
      try database.openDatabase(inDirectory: tempDir, logger: logger)
    }
    defer {
      database.databaseQueue.sync {
        database.closeDatabase()
      }
      try? FileManager.default.removeItem(at: tempDir)
    }

    let config = try UpdatesConfig.config(fromDictionary: [
      UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "http://127.0.0.1:1",
      UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1.0",
      UpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey: false
    ])
    let laterUpdate = Update(
      manifest: ManifestFactory.manifest(forManifestJSON: [:]),
      config: config,
      database: database,
      updateId: UUID(),
      scopeKey: config.scopeKey,
      commitTime: Date(),
      runtimeVersion: "1.0",
      keep: true,
      status: .StatusReady,
      isDevelopmentMode: false,
      assetsFromManifest: [],
      url: config.updateUrl,
      requestHeaders: [:]
    )
    var currentLaunchedUpdate: Update?
    var callCount = 0
    let machine = UpdatesStateMachine(
      logger: logger,
      eventManager: TestStateChangeEventManager(),
      validUpdatesStateValues: Set(UpdatesStateValue.allCases)
    )
    var capturedProcedure: FetchUpdateProcedure?
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      let procedure = FetchUpdateProcedure(
        database: database,
        config: config,
        selectionPolicy: SelectionPolicyFactory.filterAwarePolicy(withRuntimeVersion: "1.0", config: config),
        controllerQueue: DispatchQueue(label: "expo.updates.fetch.test"),
        updatesDirectory: tempDir,
        logger: logger,
        getLaunchedUpdate: {
          callCount += 1
          return currentLaunchedUpdate
        },
        successBlock: { _ in
          continuation.resume()
        },
        errorBlock: { _ in
          continuation.resume()
        }
      )
      capturedProcedure = procedure
      #expect(callCount == 0)
      currentLaunchedUpdate = laterUpdate
      machine.queueExecution(stateMachineProcedure: procedure)
    }

    #expect(callCount >= 1)
    #expect(capturedProcedure?.remoteAppLoader?.launchedUpdate?.updateId == laterUpdate.updateId)
  }

  @Test
  func `should handle startStartup and endStartup`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.startStartup)
    #expect(machine.getStateForTesting() == .idle)
    #expect(testStateChangeEventManager.lastContext?.isStartupProcedureRunning == true)

    machine.processEventForTesting(.endStartup)
    #expect(machine.getStateForTesting() == .idle)
    #expect(testStateChangeEventManager.lastContext?.isStartupProcedureRunning == false)
  }

  @Test
  func `should handle check and checkCompleteAvailable`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.check)
    #expect(machine.getStateForTesting() == .checking)
    #expect(testStateChangeEventManager.lastContext?.isChecking == true)

    machine.processEventForTesting(.checkCompleteWithUpdate(manifest: ["updateId": "0000-xxxx"]))
    #expect(machine.getStateForTesting() == .idle)
    #expect(machine.context.isChecking == false)
    #expect(machine.context.checkError == nil)
    #expect((machine.context.latestManifest?["updateId"] as? String ?? "") == "0000-xxxx")
    #expect(machine.context.isUpdateAvailable == true)
    #expect(machine.context.isUpdatePending == false)
    #expect(testStateChangeEventManager.lastContext?.isUpdateAvailable == true)
    let values = testStateChangeEventManager.lastContext
    #expect(values?.isUpdateAvailable == true)
  }

  @Test
  func `should handle check and checkCompleteUnavailable`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.check)
    #expect(machine.getStateForTesting() == .checking)

    machine.processEventForTesting(.checkCompleteUnavailable)
    #expect(machine.getStateForTesting() == .idle)
    #expect(machine.context.isChecking == false)
    #expect(machine.context.checkError == nil)
    #expect(machine.context.latestManifest == nil)
    #expect(machine.context.isUpdateAvailable == false)
    #expect(machine.context.isUpdatePending == false)
  }

  @Test
  func `should handle a completed download with an update`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.download)
    #expect(machine.getStateForTesting() == .downloading)

    machine.processEventForTesting(.downloadCompleteWithUpdate(manifest: ["updateId": "0000-xxxx"]))
    #expect(machine.getStateForTesting() == .idle)
    #expect(machine.context.isChecking == false)
    #expect(machine.context.downloadError == nil)
    #expect((machine.context.latestManifest?["updateId"] as? String ?? "") == "0000-xxxx")
    #expect((machine.context.downloadedManifest?["updateId"] as? String ?? "") == "0000-xxxx")
    #expect(machine.context.isUpdateAvailable == true)
    #expect(machine.context.isUpdatePending == true)
    #expect(machine.context.rollback == nil)
  }

  @Test
  func `should handle a completed download with a rollback`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.download)
    machine.processEventForTesting(.downloadCompleteWithUpdate(manifest: ["updateId": "0000-xxxx"]))
    #expect(machine.context.downloadedManifest != nil)

    machine.processEventForTesting(.download)
    #expect(machine.getStateForTesting() == .downloading)

    machine.processEventForTesting(.downloadCompleteWithRollback)
    #expect(machine.getStateForTesting() == .idle)
    #expect(machine.context.isDownloading == false)
    #expect(machine.context.downloadError == nil)
    #expect(machine.context.isUpdatePending == true)
    #expect(machine.context.downloadedManifest == nil)
  }

  @Test
  func `should handle download progress`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.download)
    #expect(machine.getStateForTesting() == .downloading)
    #expect(testStateChangeEventManager.lastContext?.downloadProgress == 0)

    machine.processEventForTesting(.downloadProgress(progress: 0.5))
    #expect(machine.getStateForTesting() == .downloading)
    #expect(testStateChangeEventManager.lastContext?.downloadProgress == 0.5)

    machine.processEventForTesting(.downloadCompleteUnavailable)
    #expect(machine.getStateForTesting() == .idle)
    #expect(testStateChangeEventManager.lastContext?.downloadProgress == 1)
  }

  @Test
  func `should send download progress once per 1% step`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.download)
    let assetCount = 556
    for asset in 0..<assetCount {
      for chunk in 1...4 {
        machine.processEventForTesting(.downloadProgress(progress: (Double(asset) + Double(chunk) / 4) / Double(assetCount)))
      }
    }

    #expect(testStateChangeEventManager.sendCount == 101)
    #expect(testStateChangeEventManager.lastContext?.downloadProgress == 1)
  }

  @Test
  func `should set download progress to 1 when a download completes`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    machine.processEventForTesting(.download)
    machine.processEventForTesting(.downloadProgress(progress: 0.5))
    machine.processEventForTesting(.downloadCompleteWithUpdate(manifest: ["updateId": "0000-xxxx"]))
    #expect(testStateChangeEventManager.lastContext?.downloadProgress == 1)

    machine.processEventForTesting(.download)
    machine.processEventForTesting(.downloadCompleteWithRollback)
    #expect(testStateChangeEventManager.lastContext?.downloadProgress == 1)
  }

  @Test
  func `should handle rollback`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))
    let commitTime = Date()
    machine.processEventForTesting(.check)
    #expect(machine.getStateForTesting() == .checking)

    machine.processEventForTesting(.checkCompleteWithRollback(rollbackCommitTime: commitTime))
    #expect(machine.getStateForTesting() == .idle)
    #expect(machine.context.isChecking == false)
    #expect(machine.context.checkError == nil)
    #expect(machine.context.latestManifest == nil)
    #expect(machine.context.isUpdateAvailable == true)
    #expect(machine.context.isUpdatePending == false)
    #expect(machine.context.rollback?.commitTime == commitTime)
  }

  @Test
  func `entering the downloading state first lets a download error reach the context`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    // This is the sequence both StartupProcedure implementations use when a background update
    // fails while the machine is idle.
    machine.processEventForTesting(.download)
    machine.processEventForTesting(.downloadError(errorMessage: "Failed to download remote update: HTTP 502"))

    #expect(machine.getStateForTesting() == .idle)
    #expect(machine.context.downloadError?["message"] == "Failed to download remote update: HTTP 502")
  }

  @Test
  func `an event that is not allowed from the current state is dropped`() {
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: UpdatesLogger(), eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    // `downloadError` is only allowed while downloading. From idle it must be rejected without
    // trapping, so that a startup failure cannot take down the app.
    machine.processEventForTesting(.downloadError(errorMessage: "boom"))

    #expect(machine.getStateForTesting() == .idle)
    #expect(machine.context.downloadError == nil)
  }

  @Test
  func `the warning for a dropped event carries the error message it discarded`() async throws {
    // A unique category keeps this suite's entries out of the production log file, as
    // `UpdatesLogReaderTests` does.
    let category = "expo-updates-tests-\(UUID().uuidString)"
    let logger = UpdatesLogger(category: category)
    let logReader = UpdatesLogReader(category: category)
    let since = Date()
    let testStateChangeEventManager = TestStateChangeEventManager()
    let machine = UpdatesStateMachine(logger: logger, eventManager: testStateChangeEventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))

    // Some callers reach `processStateEvent` without logging the failure themselves, so this
    // warning is the only record of what was lost.
    machine.processEventForTesting(.downloadError(errorMessage: "Failed to download remote update: HTTP 502"))

    let entry = try #require(UpdatesLogEntry.create(from: try await droppedEventWarning(logReader: logReader, newerThan: since)))
    #expect(entry.key == "system.stateMachineEventDropped")
    #expect(entry.message.contains("event = downloadError"))
    #expect(entry.values?["error"] == "Failed to download remote update: HTTP 502")
  }

  @Test
  func `serial executor queue handles concurrent queuing and synchronous completion`() async {
    final class CallbackProcedure: StateMachineProcedure {
      private let body: (ProcedureContext) -> Void

      init(_ body: @escaping (ProcedureContext) -> Void) {
        self.body = body
      }

      func run(procedureContext: ProcedureContext) {
        body(procedureContext)
      }

      func getLoggerTimerLabel() -> String {
        return "test.procedure"
      }
    }

    let category = "expo-updates-tests-\(UUID().uuidString)"
    let logger = UpdatesLogger(category: category)
    let reader = UpdatesLogReader(category: category)
    let stateContext = StateMachineProcedureContext(
      processStateEventCallback: { _ in },
      getCurrentStateCallback: { .idle },
      resetStateAfterRestartCallback: {}
    )
    let executor = StateMachineSerialExecutorQueue(
      updatesLogger: logger,
      stateMachineProcedureContext: stateContext
    )

    // Synchronous completion while other procedures are already queued must not deadlock,
    // must drain iteratively, and must preserve FIFO order.
    let orderLock = NSLock()
    var syncOrder: [Int] = []
    let syncTotal = 20
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      var releaseFirst: (() -> Void)?
      executor.queueExecution(stateMachineProcedure: CallbackProcedure { context in
        orderLock.withLock { syncOrder.append(0) }
        releaseFirst = { context.onComplete() }
      })
      for index in 1..<syncTotal {
        executor.queueExecution(stateMachineProcedure: CallbackProcedure { context in
          orderLock.withLock { syncOrder.append(index) }
          context.onComplete()
          if index == syncTotal - 1 {
            continuation.resume()
          }
        })
      }
      releaseFirst?()
    }
    #expect(syncOrder == Array(0..<syncTotal))

    // Concurrent `queueExecution` calls from multiple queues must execute strictly one at a time.
    let totalCount = 24
    let metricsLock = NSLock()
    var activeCount = 0
    var maxActiveCount = 0
    var completedCount = 0

    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      let callerQueues = (0..<4).map { DispatchQueue(label: "expo.updates.test.caller.\($0)") }
      let workerQueue = DispatchQueue(label: "expo.updates.test.worker", attributes: .concurrent)

      for index in 0..<totalCount {
        callerQueues[index % callerQueues.count].async {
          executor.queueExecution(stateMachineProcedure: CallbackProcedure { context in
            metricsLock.withLock {
              activeCount += 1
              maxActiveCount = max(maxActiveCount, activeCount)
            }
            let finish = {
              metricsLock.withLock { activeCount -= 1 }
              context.onComplete()
              let done: Bool = metricsLock.withLock {
                completedCount += 1
                return completedCount == totalCount
              }
              if done {
                continuation.resume()
              }
            }
            if index.isMultiple(of: 3) {
              finish()
            } else {
              workerQueue.async {
                finish()
              }
            }
          })
        }
      }
    }

    #expect(maxActiveCount == 1)
    #expect(completedCount == totalCount)

    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      reader.clearLogEntries { _ in
        continuation.resume()
      }
    }
  }

  /// The log handler writes asynchronously, so poll until the warning lands.
  private func droppedEventWarning(logReader: UpdatesLogReader, newerThan: Date) async throws -> String {
    for _ in 0..<50 {
      let entries = logReader.getLogEntries(newerThan: newerThan).filter { entry in
        entry.contains("invalid transition requested, event dropped")
      }
      if let entry = entries.first {
        return entry
      }
      try await Task.sleep(for: .milliseconds(100))
    }
    Issue.record("No dropped-event warning was written to the updates log")
    return ""
  }
}
