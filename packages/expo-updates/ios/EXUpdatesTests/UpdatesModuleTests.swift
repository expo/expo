// Copyright (c) 2026 650 Industries, Inc. All rights reserved.

import EXManifests
import EXUpdatesInterface
import ExpoModulesCore
import ExpoModulesTestCore
import Foundation
import Testing

@testable import EXUpdates

private struct TestUnderlyingError: Error, LocalizedError {
  let message: String
  var errorDescription: String? { message }
}

private final class OpaqueNonEncodableValue {}

private final class MockUpdatesAppController: InternalAppControllerInterface {
  weak var delegate: AppControllerDelegate?
  var isActiveController: Bool = true
  var updatesDirectory: URL?
  var reloadScreenManager: Reloadable?
  var eventManager: UpdatesEventManager = NoOpUpdatesEventManager()
  var isStarted: Bool = true

  var constants: UpdatesModuleConstants
  var getConstantsCalls = 0
  var requestRelaunchCalls = 0
  var checkForUpdateHandler: ((_ success: @escaping (CheckForUpdateResult) -> Void, _ error: @escaping (Exception) -> Void) -> Void)?
  var fetchUpdateHandler: ((_ success: @escaping (FetchUpdateResult) -> Void, _ error: @escaping (Exception) -> Void) -> Void)?

  init(constants: UpdatesModuleConstants) {
    self.constants = constants
  }

  func launchAssetUrl() -> URL? { nil }
  func start() {}
  func onEventListenerStartObserving() {}

  func getConstantsForModule() -> UpdatesModuleConstants {
    getConstantsCalls += 1
    return constants
  }

  func requestRelaunch(success: @escaping () -> Void, error: @escaping (Exception) -> Void) {
    requestRelaunchCalls += 1
    success()
  }

  func checkForUpdate(
    success successBlockArg: @escaping (CheckForUpdateResult) -> Void,
    error errorBlockArg: @escaping (Exception) -> Void
  ) {
    if let checkForUpdateHandler {
      checkForUpdateHandler(successBlockArg, errorBlockArg)
    } else {
      errorBlockArg(UpdatesDisabledException("Updates.checkForUpdateAsync()"))
    }
  }

  func fetchUpdate(
    success successBlockArg: @escaping (FetchUpdateResult) -> Void,
    error errorBlockArg: @escaping (Exception) -> Void
  ) {
    if let fetchUpdateHandler {
      fetchUpdateHandler(successBlockArg, errorBlockArg)
    } else {
      errorBlockArg(UpdatesDisabledException("Updates.fetchUpdateAsync()"))
    }
  }

  func getExtraParams(
    success successBlockArg: @escaping ([String: String]?) -> Void,
    error errorBlockArg: @escaping (Exception) -> Void
  ) {
    successBlockArg([:])
  }

  func setExtraParam(
    key: String,
    value: String?,
    success successBlockArg: @escaping () -> Void,
    error errorBlockArg: @escaping (Exception) -> Void
  ) {
    successBlockArg()
  }

  func setUpdateURLAndRequestHeadersOverride(_ configOverride: UpdatesConfigOverride?) throws {}
  func setUpdateRequestHeadersOverride(_ requestHeaders: [String: String]?) throws {}
}

private func makeTestUpdate(
  id: UUID = UUID(),
  commitTime: Date = Date(timeIntervalSince1970: 1_700_000_000.456),
  rawManifest: [String: Any]
) throws -> Update {
  let config = try UpdatesConfig.config(fromDictionary: [
    UpdatesConfig.EXUpdatesConfigUpdateUrlKey: "https://u.expo.dev/test",
    UpdatesConfig.EXUpdatesConfigRuntimeVersionKey: "1.0.0"
  ])
  return Update(
    manifest: ExpoUpdatesManifest(rawManifestJSON: rawManifest),
    config: config,
    database: nil,
    updateId: id,
    scopeKey: "test-scope",
    commitTime: commitTime,
    runtimeVersion: "1.0.0",
    keep: true,
    status: .StatusReady,
    isDevelopmentMode: false,
    assetsFromManifest: [],
    url: URL(string: "https://u.expo.dev/test"),
    requestHeaders: ["expo-channel-name": "production"]
  )
}

private func makeBaseConstants(
  launchedUpdate: Update? = nil,
  launchDuration: Double? = nil,
  embeddedUpdate: Update? = nil,
  emergencyLaunchException: Error? = nil,
  isEnabled: Bool = true,
  isUsingEmbeddedAssets: Bool = false,
  runtimeVersion: String? = "1.0.0",
  checkOnLaunch: CheckAutomaticallyConfig = .Always,
  requestHeaders: [String: String] = [:],
  assetFilesMap: [String: Any]? = nil,
  shouldDeferToNative: Bool = false,
  initialContext: UpdatesStateContext = UpdatesStateContext()
) -> UpdatesModuleConstants {
  return UpdatesModuleConstants(
    launchedUpdate: launchedUpdate,
    launchDuration: launchDuration,
    embeddedUpdate: embeddedUpdate,
    emergencyLaunchException: emergencyLaunchException,
    isEnabled: isEnabled,
    isUsingEmbeddedAssets: isUsingEmbeddedAssets,
    runtimeVersion: runtimeVersion,
    checkOnLaunch: checkOnLaunch,
    requestHeaders: requestHeaders,
    assetFilesMap: assetFilesMap,
    shouldDeferToNativeForAPIMethodAvailabilityInDevelopment: shouldDeferToNative,
    initialContext: initialContext
  )
}

@Suite("UpdatesModule")
@JavaScriptActor
struct UpdatesModuleTests {
  private func registerModule(
    controller: MockUpdatesAppController,
    logCategory: String? = nil
  ) throws -> (AppContext, ExpoRuntime) {
    let appContext = TestAppContext()
    let runtime = try appContext.runtime
    let module = UpdatesModule(appContext: appContext)
    module.appControllerOverride = controller
    if let logCategory {
      module.logReaderFactory = { UpdatesLogReader(category: logCategory) }
    }
    appContext.moduleRegistry.register(module: module, name: nil)
    return (appContext, runtime)
  }

  // `TestAppContext` runs Hermes on a dedicated JavaScript thread, so all JSI reads and drops
  // go through `runtime.execute`.
  private func evalBool(_ runtime: ExpoRuntime, _ script: String) async throws -> Bool {
    return try await runtime.execute {
      try runtime.eval(script).asBool()
    }
  }

  private func evalInt(_ runtime: ExpoRuntime, _ script: String) async throws -> Int {
    return try await runtime.execute {
      try runtime.eval(script).asInt()
    }
  }

  private func evalDouble(_ runtime: ExpoRuntime, _ script: String) async throws -> Double {
    return try await runtime.execute {
      try runtime.eval(script).asDouble()
    }
  }

  private func evalString(_ runtime: ExpoRuntime, _ script: String) async throws -> String {
    return try await runtime.execute {
      try runtime.eval(script).asString()
    }
  }

  private func evalAsyncString(_ runtime: ExpoRuntime, _ script: String) async throws -> String {
    let value = try await runtime.evalAsync(script).ref()
    return try await runtime.execute {
      try value.take().asString()
    }
  }

  private func evalAsyncInt(_ runtime: ExpoRuntime, _ script: String) async throws -> Int {
    let value = try await runtime.evalAsync(script).ref()
    return try await runtime.execute {
      try value.take().asInt()
    }
  }

  private func evalAsyncVoid(_ runtime: ExpoRuntime, _ script: String) async throws {
    let value = try await runtime.evalAsync(script).ref()
    try await runtime.execute {
      let _: JavaScriptValue = try value.take()
    }
  }

  private func evalAsyncJSONObject(_ runtime: ExpoRuntime, _ script: String) async throws -> [String: Any] {
    let jsonString = try await evalAsyncString(runtime, script)
    return try #require(
      JSONSerialization.jsonObject(with: Data(jsonString.utf8)) as? [String: Any]
    )
  }

  private func clearLogEntries(reader: UpdatesLogReader) async {
    await withCheckedContinuation { continuation in
      reader.clearLogEntries { _ in
        continuation.resume()
      }
    }
  }

  private func appendRawLogLine(category: String, entry: String) async {
    await withCheckedContinuation { continuation in
      let persistentLog = PersistentFileLog(category: category)
      persistentLog.appendEntry(entry: entry) { _ in
        continuation.resume()
      }
    }
  }

  // MARK: - Module registration and constants

  @Test
  func `registers under ExpoUpdates and reads constants lazily once`() async throws {
    let updateId = try #require(UUID(uuidString: "11111111-2222-3333-4444-555555555555"))
    let rawManifest: [String: Any] = [
      "id": updateId.uuidString.lowercased(),
      "createdAt": "2026-01-02T03:04:05.000Z",
      "runtimeVersion": "1.0.0",
      "launchAsset": [
        "key": "bundle",
        "url": "https://cdn.example.com/bundles/main.hbc",
        "contentType": "application/javascript"
      ],
      "assets": [
        ["key": "icon", "url": "https://cdn.example.com/assets/icon.png", "fileExtension": ".png"]
      ],
      "metadata": ["branchName": "main", "count": 3, "enabled": true]
    ]
    let update = try makeTestUpdate(id: updateId, rawManifest: rawManifest)
    let controller = MockUpdatesAppController(constants: makeBaseConstants(
      launchedUpdate: update,
      launchDuration: 42.5,
      embeddedUpdate: update,
      emergencyLaunchException: TestUnderlyingError(message: "fallback reason"),
      isEnabled: true,
      isUsingEmbeddedAssets: true,
      runtimeVersion: "1.0.0",
      checkOnLaunch: .WifiOnly,
      requestHeaders: ["expo-channel-name": "production"],
      assetFilesMap: [
        "icon.png": "file:///var/mobile/assets/icon.png",
        "logo.svg": "file:///var/mobile/assets/logo.svg"
      ],
      shouldDeferToNative: true
    ))
    let (appContext, runtime) = try registerModule(controller: controller)
    defer { withExtendedLifetime(appContext) {} }

    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates != null") == true)
    #expect(try await evalBool(runtime, "expo.modules.UpdatesModule === undefined") == true)
    // Building the module object does not read constants until JS accesses one.
    #expect(controller.getConstantsCalls == 0)

    // First read of manifest parses JSON and caches the same object reference.
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.manifest.id") == updateId.uuidString.lowercased())
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.manifest.launchAsset.url") == "https://cdn.example.com/bundles/main.hbc")
    #expect(try await evalInt(runtime, "expo.modules.ExpoUpdates.manifest.metadata.count") == 3)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.manifest.metadata.enabled") == true)
    #expect(try await evalInt(runtime, "expo.modules.ExpoUpdates.manifest.assets.length") == 1)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.manifest === expo.modules.ExpoUpdates.manifest") == true)

    // Cached manifest property is read-only after first read.
    let assignReadOnlyScript = """
      (() => {
        'use strict';
        try { expo.modules.ExpoUpdates.manifest = {}; return false; }
        catch (e) { return true; }
      })()
    """
    #expect(try await evalBool(runtime, assignReadOnlyScript) == true)

    // Scalar and map constants match the controller snapshot.
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.isEmergencyLaunch") == true)
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.emergencyLaunchReason") == "fallback reason")
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.isEmbeddedLaunch") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.isEnabled") == true)
    #expect(try await evalDouble(runtime, "expo.modules.ExpoUpdates.launchDuration") == 42.5)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.isUsingEmbeddedAssets") == true)
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.runtimeVersion") == "1.0.0")
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.checkAutomatically") == "WIFI_ONLY")
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.channel") == "production")
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.shouldDeferToNativeForAPIMethodAvailabilityInDevelopment") == true)
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.updateId") == updateId.uuidString)
    #expect(try await evalDouble(runtime, "expo.modules.ExpoUpdates.commitTime") == 1_700_000_000_456)
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.localAssets['icon.png']") == "file:///var/mobile/assets/icon.png")
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.localAssets === expo.modules.ExpoUpdates.localAssets") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext === expo.modules.ExpoUpdates.initialContext") == true)

    // All constant reads shared a single `getConstantsForModule()` snapshot.
    #expect(controller.getConstantsCalls == 1)

    // definition() methods also route through appControllerOverride.
    try await evalAsyncVoid(runtime, "expo.modules.ExpoUpdates.reload(null)")
    #expect(controller.requestRelaunchCalls == 1)

    // Legacy map stays intact for external callers such as Expo Go.
    let legacyMap = controller.constants.toModuleConstantsMap()
    #expect(legacyMap["manifest"] != nil)
    #expect(legacyMap["localAssets"] != nil)
    #expect(legacyMap["initialContext"] != nil)
  }

  @Test
  func `returns null for absent optional constants`() async throws {
    let controller = MockUpdatesAppController(constants: makeBaseConstants(
      isEnabled: false,
      runtimeVersion: nil,
      checkOnLaunch: .Never
    ))
    let (appContext, runtime) = try registerModule(controller: controller)
    defer { withExtendedLifetime(appContext) {} }

    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.manifest === null") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.updateId === null") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.commitTime === null") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.localAssets === null") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.emergencyLaunchReason === null") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.launchDuration === null") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.isEmbeddedLaunch") == false)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.isEmergencyLaunch") == false)
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.runtimeVersion").isEmpty == true)
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.channel").isEmpty == true)
    #expect(
      try await evalBool(runtime, "expo.modules.ExpoUpdates.shouldDeferToNativeForAPIMethodAvailabilityInDevelopment")
        == UpdatesUtils.isNativeDebuggingEnabled()
    )
  }

  @Test
  func `handles non-JSON values safely without crashing`() async throws {
    let sampleUrl = try #require(URL(string: "https://cdn.example.com/non-json.png"))
    let nonJsonManifest: [String: Any] = [
      "id": "non-json-manifest",
      "score": Double.nan
    ]
    let update = try makeTestUpdate(rawManifest: nonJsonManifest)
    let contextWithNonJson = UpdatesStateContext().copyAndIncrementSequenceNumber {
      $0.isUpdateAvailable = true
      $0.latestManifest = nonJsonManifest
      $0.downloadedManifest = ["bad": OpaqueNonEncodableValue()]
    }
    let controller = MockUpdatesAppController(constants: makeBaseConstants(
      launchedUpdate: update,
      assetFilesMap: [
        "count": 42,
        "nanValue": Double.nan,
        "assetUrl": sampleUrl
      ],
      initialContext: contextWithNonJson
    ))
    let (appContext, runtime) = try registerModule(controller: controller)
    defer { withExtendedLifetime(appContext) {} }

    // Non-JSON manifest and non-string localAssets return null instead of crashing.
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.manifest === null") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.localAssets === null") == true)

    // initialContext preserves all other fields and nulls invalid manifest fields.
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.isUpdateAvailable") == true)
    #expect(try await evalInt(runtime, "expo.modules.ExpoUpdates.initialContext.sequenceNumber") == 1)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.latestManifest === null") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.downloadedManifest === null") == true)

    // checkForUpdateAsync and fetchUpdateAsync reject with coded errors instead of crashing.
    controller.checkForUpdateHandler = { success, _ in
      success(.updateAvailable(manifest: nonJsonManifest))
    }
    let checkInvalidError = try await evalAsyncJSONObject(runtime, """
      (async () => {
        try {
          await expo.modules.ExpoUpdates.checkForUpdateAsync();
          return JSON.stringify({ threw: false });
        } catch (e) {
          return JSON.stringify({ threw: true, code: e.code, message: e.message });
        }
      })()
    """)
    #expect(checkInvalidError["threw"] as? Bool == true)
    #expect(checkInvalidError["code"] as? String == "ERR_UPDATES_CHECK")
    #expect((checkInvalidError["message"] as? String)?.contains("NaN") == true)

    controller.fetchUpdateHandler = { success, _ in
      success(.success(manifest: nonJsonManifest))
    }
    let fetchInvalidError = try await evalAsyncJSONObject(runtime, """
      (async () => {
        try {
          await expo.modules.ExpoUpdates.fetchUpdateAsync();
          return JSON.stringify({ threw: false });
        } catch (e) {
          return JSON.stringify({ threw: true, code: e.code, message: e.message });
        }
      })()
    """)
    #expect(fetchInvalidError["threw"] as? Bool == true)
    #expect(fetchInvalidError["code"] as? String == "ERR_UPDATES_FETCH")
    #expect((fetchInvalidError["message"] as? String)?.contains("NaN") == true)
  }

  @Test
  func `initialContext encodes both empty and populated state fields and matches json keys`() async throws {
    // Empty context
    let emptyContext = UpdatesStateContext()
    let emptyController = MockUpdatesAppController(constants: makeBaseConstants(initialContext: emptyContext))
    let (emptyAppContext, emptyRuntime) = try registerModule(controller: emptyController)
    defer { withExtendedLifetime(emptyAppContext) {} }

    let emptyKeysJson = try await evalString(emptyRuntime, "JSON.stringify(Object.keys(expo.modules.ExpoUpdates.initialContext))")
    let emptyKeys = try #require(JSONSerialization.jsonObject(with: Data(emptyKeysJson.utf8)) as? [String])
    #expect(Set(emptyKeys) == Set(emptyContext.json.keys))
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.isStartupProcedureRunning") == false)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.isUpdateAvailable") == false)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.isUpdatePending") == false)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.isChecking") == false)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.isDownloading") == false)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.isRestarting") == false)
    #expect(try await evalInt(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.restartCount") == 0)
    #expect(try await evalInt(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.sequenceNumber") == 0)
    #expect(try await evalDouble(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.downloadProgress") == 0)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.latestManifest === null") == true)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.downloadedManifest === null") == true)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.checkError === null") == true)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.downloadError === null") == true)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.lastCheckForUpdateTimeString === null") == true)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.rollback === null") == true)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.downloadStartTime === null") == true)
    #expect(try await evalBool(emptyRuntime, "expo.modules.ExpoUpdates.initialContext.downloadFinishTime === null") == true)

    // Populated context
    let manifest: [String: Any] = [
      "id": "update-123",
      "launchAsset": ["url": "https://cdn.example.com/bundle.hbc"]
    ]
    let checkDate = Date(timeIntervalSince1970: 1_700_000_100)
    let rollbackDate = Date(timeIntervalSince1970: 1_700_000_050)
    let startDate = Date(timeIntervalSince1970: 1_700_000_200.25)
    let finishDate = Date(timeIntervalSince1970: 1_700_000_201.75)

    let populatedContext = UpdatesStateContext()
      .resetCopyWithIncrementedRestartCountAndSequenceNumber()
      .resetCopyWithIncrementedRestartCountAndSequenceNumber()
      .copyAndIncrementSequenceNumber {
        $0.isStartupProcedureRunning = true
        $0.isUpdateAvailable = true
        $0.isUpdatePending = true
        $0.isChecking = true
        $0.isDownloading = true
        $0.isRestarting = true
        $0.latestManifest = manifest
        $0.downloadedManifest = manifest
        $0.checkError = ["message": "check err"]
        $0.downloadError = ["message": "dl err"]
        $0.downloadProgress = 0.75
        $0.lastCheckForUpdateTime = checkDate
        $0.rollback = UpdatesStateContextRollback(commitTime: rollbackDate)
        $0.downloadStartTime = startDate
        $0.downloadFinishTime = finishDate
      }

    let controller = MockUpdatesAppController(constants: makeBaseConstants(initialContext: populatedContext))
    let (appContext, runtime) = try registerModule(controller: controller)
    defer { withExtendedLifetime(appContext) {} }

    let populatedKeysJson = try await evalString(runtime, "JSON.stringify(Object.keys(expo.modules.ExpoUpdates.initialContext))")
    let populatedKeys = try #require(JSONSerialization.jsonObject(with: Data(populatedKeysJson.utf8)) as? [String])
    #expect(Set(populatedKeys) == Set(populatedContext.json.keys))
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.isStartupProcedureRunning") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.isUpdateAvailable") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.isUpdatePending") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.isChecking") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.isDownloading") == true)
    #expect(try await evalBool(runtime, "expo.modules.ExpoUpdates.initialContext.isRestarting") == true)
    #expect(try await evalInt(runtime, "expo.modules.ExpoUpdates.initialContext.restartCount") == 2)
    #expect(try await evalInt(runtime, "expo.modules.ExpoUpdates.initialContext.sequenceNumber") == 3)
    #expect(try await evalDouble(runtime, "expo.modules.ExpoUpdates.initialContext.downloadProgress") == 0.75)
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.initialContext.latestManifest.id") == "update-123")
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.initialContext.downloadedManifest.launchAsset.url") == "https://cdn.example.com/bundle.hbc")
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.initialContext.checkError.message") == "check err")
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.initialContext.downloadError.message") == "dl err")
    #expect(
      try await evalString(runtime, "expo.modules.ExpoUpdates.initialContext.lastCheckForUpdateTimeString")
        == iso8601DateFormatter.string(from: checkDate)
    )
    #expect(try await evalString(runtime, "expo.modules.ExpoUpdates.initialContext.rollback.commitTime") == iso8601DateFormatter.string(from: rollbackDate))
    #expect(try await evalInt(runtime, "expo.modules.ExpoUpdates.initialContext.downloadStartTime") == 1_700_000_200_250)
    #expect(try await evalInt(runtime, "expo.modules.ExpoUpdates.initialContext.downloadFinishTime") == 1_700_000_201_750)
  }

  // MARK: - checkForUpdateAsync

  @Test
  func `checkForUpdateAsync returns parsed manifest and handles all outcomes`() async throws {
    let controller = MockUpdatesAppController(constants: makeBaseConstants())
    let (appContext, runtime) = try registerModule(controller: controller)
    defer { withExtendedLifetime(appContext) {} }

    // updateAvailable
    controller.checkForUpdateHandler = { success, _ in
      success(.updateAvailable(manifest: [
        "id": "remote-1",
        "launchAsset": ["url": "https://cdn.example.com/remote-1.hbc"]
      ]))
    }
    let available = try await evalAsyncJSONObject(
      runtime,
      "(async () => JSON.stringify(await expo.modules.ExpoUpdates.checkForUpdateAsync()))()"
    )
    #expect(available["isAvailable"] as? Bool == true)
    #expect(available["isRollBackToEmbedded"] as? Bool == false)
    #expect(available["reason"] == nil)
    let manifestDict = try #require(available["manifest"] as? [String: Any])
    #expect(manifestDict["id"] as? String == "remote-1")

    // noUpdateAvailable
    controller.checkForUpdateHandler = { success, _ in
      success(.noUpdateAvailable(reason: .noUpdateAvailableOnServer))
    }
    let unavailable = try await evalAsyncJSONObject(
      runtime,
      "(async () => JSON.stringify(await expo.modules.ExpoUpdates.checkForUpdateAsync()))()"
    )
    #expect(unavailable["isAvailable"] as? Bool == false)
    #expect(unavailable["isRollBackToEmbedded"] as? Bool == false)
    #expect(unavailable["reason"] as? String == "noUpdateAvailableOnServer")
    #expect(unavailable["manifest"] == nil)

    // rollBackToEmbedded
    controller.checkForUpdateHandler = { success, _ in
      success(.rollBackToEmbedded(commitTime: Date()))
    }
    let rollback = try await evalAsyncJSONObject(
      runtime,
      "(async () => JSON.stringify(await expo.modules.ExpoUpdates.checkForUpdateAsync()))()"
    )
    #expect(rollback["isAvailable"] as? Bool == false)
    #expect(rollback["isRollBackToEmbedded"] as? Bool == true)

    // error result rejects with ERR_UPDATES_CHECK
    controller.checkForUpdateHandler = { success, _ in
      success(.error(error: TestUnderlyingError(message: "502 bad gateway")))
    }
    let checkError = try await evalAsyncJSONObject(runtime, """
      (async () => {
        try {
          await expo.modules.ExpoUpdates.checkForUpdateAsync();
          return JSON.stringify({ threw: false });
        } catch (e) {
          return JSON.stringify({ threw: true, code: e.code, message: e.message });
        }
      })()
    """)
    #expect(checkError["threw"] as? Bool == true)
    #expect(checkError["code"] as? String == "ERR_UPDATES_CHECK")
    #expect((checkError["message"] as? String)?.contains("502 bad gateway") == true)

    // controller error rejects with ERR_UPDATES_DISABLED
    controller.checkForUpdateHandler = { _, error in
      error(UpdatesDisabledException("Updates.checkForUpdateAsync()"))
    }
    let disabledCode = try await evalAsyncString(runtime, """
      (async () => {
        try { await expo.modules.ExpoUpdates.checkForUpdateAsync(); return ''; }
        catch (e) { return e.code; }
      })()
    """)
    #expect(disabledCode == "ERR_UPDATES_DISABLED")
  }

  // MARK: - fetchUpdateAsync

  @Test
  func `fetchUpdateAsync returns parsed manifest and handles all outcomes`() async throws {
    let controller = MockUpdatesAppController(constants: makeBaseConstants())
    let (appContext, runtime) = try registerModule(controller: controller)
    defer { withExtendedLifetime(appContext) {} }

    // success
    controller.fetchUpdateHandler = { success, _ in
      success(.success(manifest: ["id": "fetched-1", "assets": []]))
    }
    let successDict = try await evalAsyncJSONObject(
      runtime,
      "(async () => JSON.stringify(await expo.modules.ExpoUpdates.fetchUpdateAsync()))()"
    )
    #expect(successDict["isNew"] as? Bool == true)
    #expect(successDict["isRollBackToEmbedded"] as? Bool == false)
    #expect((successDict["manifest"] as? [String: Any])?["id"] as? String == "fetched-1")

    // failure
    controller.fetchUpdateHandler = { success, _ in
      success(.failure)
    }
    let failureDict = try await evalAsyncJSONObject(
      runtime,
      "(async () => JSON.stringify(await expo.modules.ExpoUpdates.fetchUpdateAsync()))()"
    )
    #expect(failureDict["isNew"] as? Bool == false)
    #expect(failureDict["isRollBackToEmbedded"] as? Bool == false)
    #expect(failureDict["manifest"] == nil)

    // rollBackToEmbedded
    controller.fetchUpdateHandler = { success, _ in
      success(.rollBackToEmbedded)
    }
    let rollbackDict = try await evalAsyncJSONObject(
      runtime,
      "(async () => JSON.stringify(await expo.modules.ExpoUpdates.fetchUpdateAsync()))()"
    )
    #expect(rollbackDict["isNew"] as? Bool == false)
    #expect(rollbackDict["isRollBackToEmbedded"] as? Bool == true)

    // error rejects with ERR_UPDATES_FETCH
    controller.fetchUpdateHandler = { success, _ in
      success(.error(error: TestUnderlyingError(message: "network timeout")))
    }
    let fetchError = try await evalAsyncJSONObject(runtime, """
      (async () => {
        try {
          await expo.modules.ExpoUpdates.fetchUpdateAsync();
          return JSON.stringify({ threw: false });
        } catch (e) {
          return JSON.stringify({ threw: true, code: e.code, message: e.message });
        }
      })()
    """)
    #expect(fetchError["threw"] as? Bool == true)
    #expect(fetchError["code"] as? String == "ERR_UPDATES_FETCH")
    #expect((fetchError["message"] as? String)?.contains("network timeout") == true)
  }

  // MARK: - readLogEntriesAsync

  @Test
  func `readLogEntriesAsync encodes entries, omits nil optional keys, and respects maxAge`() async throws {
    let category = "expo-updates-module-tests-\(UUID().uuidString)"
    let logger = UpdatesLogger(category: category)
    let reader = UpdatesLogReader(category: category)

    do {
      let controller = MockUpdatesAppController(constants: makeBaseConstants())
      let (appContext, runtime) = try registerModule(controller: controller, logCategory: category)
      defer { withExtendedLifetime(appContext) {} }

      // Empty log file returns [].
      let emptyCount = try await evalAsyncInt(
        runtime,
        "(async () => (await expo.modules.ExpoUpdates.readLogEntriesAsync(3600000)).length)()"
      )
      #expect(emptyCount == 0)

      // Write an old entry outside maxAge, a minimal entry, a timed entry, an error entry,
      // and an entry with a timestamp larger than Number.MAX_SAFE_INTEGER.
      let oldTimestamp = UInt(Date(timeIntervalSinceNow: -600).timeIntervalSince1970 * 1000)
      let oldEntry = UpdatesLogEntry(
        timestamp: oldTimestamp,
        message: "Stale entry",
        code: UpdatesErrorCode.none.asString,
        level: "info"
      )
      if let oldJson = oldEntry.asString() {
        await appendRawLogLine(category: category, entry: "xx\(oldJson)")
      }

      logger.info(message: "Plain info entry")
      logger.error(
        .localAssetMissing,
        cause: TestUnderlyingError(message: "missing file"),
        values: ["assetKey": "asset-1"],
        updateId: "upd-1",
        assetId: "asset-1"
      )

      // Write the timed entry directly so the test does not depend on Logger.minLevel in Release builds.
      let timedLogEntry = UpdatesLogEntry(
        timestamp: UInt(Date().timeIntervalSince1970 * 1000),
        message: "test-timer",
        code: UpdatesErrorCode.none.asString,
        level: "timer",
        duration: 12.5
      )
      if let timedJson = timedLogEntry.asString() {
        await appendRawLogLine(category: category, entry: "xx\(timedJson)")
      }

      let unsafeTimestampEntry = UpdatesLogEntry(
        timestamp: UInt(1 << 54),
        message: "Large timestamp entry",
        code: UpdatesErrorCode.none.asString,
        level: "info"
      )
      if let unsafeJson = unsafeTimestampEntry.asString() {
        await appendRawLogLine(category: category, entry: "xx\(unsafeJson)")
      }

      // maxAge = 60_000 ms filters out the 600-second-old entry while keeping the other 4 entries.
      let entriesJson = try await evalAsyncString(runtime, """
        (async () => {
          const entries = await expo.modules.ExpoUpdates.readLogEntriesAsync(60000);
          return JSON.stringify(entries.map((entry) => ({
            entry,
            hasUpdateId: 'updateId' in entry,
            hasDuration: 'duration' in entry,
            hasStacktrace: 'stacktrace' in entry,
            hasKey: 'key' in entry,
            hasValues: 'values' in entry
          })));
        })()
      """)
      let rows = try #require(
        JSONSerialization.jsonObject(with: Data(entriesJson.utf8)) as? [[String: Any]]
      )
      #expect(rows.count == 4)

      let first = rows[0]
      let firstEntry = try #require(first["entry"] as? [String: Any])
      #expect(firstEntry["message"] as? String == "Plain info entry")
      #expect(firstEntry["level"] as? String == "info")
      #expect(first["hasUpdateId"] as? Bool == false)
      #expect(first["hasDuration"] as? Bool == false)
      #expect(first["hasStacktrace"] as? Bool == false)
      #expect(first["hasKey"] as? Bool == false)
      #expect(first["hasValues"] as? Bool == false)

      let errored = rows[1]
      let erroredEntry = try #require(errored["entry"] as? [String: Any])
      #expect(erroredEntry["level"] as? String == "error")
      #expect(erroredEntry["code"] as? String == "AssetsFailedToLoad")
      #expect(erroredEntry["updateId"] as? String == "upd-1")
      #expect(erroredEntry["assetId"] as? String == "asset-1")
      #expect(erroredEntry["key"] as? String == UpdatesLogMessage.localAssetMissing.rawValue)
      #expect((erroredEntry["values"] as? [String: String])?["assetKey"] == "asset-1")
      #expect(errored["hasUpdateId"] as? Bool == true)
      #expect(errored["hasStacktrace"] as? Bool == true)
      #expect(errored["hasKey"] as? Bool == true)
      #expect(errored["hasValues"] as? Bool == true)

      let timed = rows[2]
      let timedEntry = try #require(timed["entry"] as? [String: Any])
      #expect(timedEntry["message"] as? String == "test-timer")
      #expect(timed["hasDuration"] as? Bool == true)
      #expect(timedEntry["duration"] as? Double == 12.5)

      let largeTimestamp = rows[3]
      let largeTimestampEntry = try #require(largeTimestamp["entry"] as? [String: Any])
      #expect(largeTimestampEntry["message"] as? String == "Large timestamp entry")
      #expect(largeTimestampEntry["timestamp"] as? Double == Double(UInt(1 << 54)))
    } catch {
      await clearLogEntries(reader: reader)
      throw error
    }

    await clearLogEntries(reader: reader)
  }
}
