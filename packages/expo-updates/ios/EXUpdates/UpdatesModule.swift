// Copyright 2019 650 Industries. All rights reserved.

import ExpoModulesCore
import Foundation

@Record
internal struct CheckForUpdateAvailableRecord: Sendable {
  var isAvailable: Bool = true
  var isRollBackToEmbedded: Bool = false
  var manifest: RawJSON
}

@Record
internal struct CheckForUpdateUnavailableRecord: Sendable {
  var isAvailable: Bool = false
  var isRollBackToEmbedded: Bool = false
  var reason: String
}

@Record
internal struct CheckForUpdateRollBackRecord: Sendable {
  var isAvailable: Bool = false
  var isRollBackToEmbedded: Bool = true
}

@Union
internal enum CheckForUpdateResponse: Sendable {
  case available(CheckForUpdateAvailableRecord)
  case unavailable(CheckForUpdateUnavailableRecord)
  case rollBackToEmbedded(CheckForUpdateRollBackRecord)

  static func from(_ result: CheckForUpdateResult) throws -> CheckForUpdateResponse {
    switch result {
    case .noUpdateAvailable(let reason):
      return .unavailable(CheckForUpdateUnavailableRecord(
        isAvailable: false,
        isRollBackToEmbedded: false,
        reason: reason.rawValue
      ))
    case .updateAvailable(let manifest):
      do {
        return .available(CheckForUpdateAvailableRecord(
          isAvailable: true,
          isRollBackToEmbedded: false,
          manifest: try RawJSON(jsonObject: manifest)
        ))
      } catch {
        throw CheckForUpdateException(error)
      }
    case .rollBackToEmbedded:
      return .rollBackToEmbedded(CheckForUpdateRollBackRecord())
    case .error(let error):
      throw CheckForUpdateException(error)
    }
  }
}

@Record
internal struct FetchUpdateSuccessRecord: Sendable {
  var isNew: Bool = true
  var isRollBackToEmbedded: Bool = false
  var manifest: RawJSON
}

@Record
internal struct FetchUpdateNoNewRecord: Sendable {
  var isNew: Bool = false
  var isRollBackToEmbedded: Bool
}

@Union
internal enum FetchUpdateResponse: Sendable {
  case success(FetchUpdateSuccessRecord)
  case noNew(FetchUpdateNoNewRecord)

  static func from(_ result: FetchUpdateResult) throws -> FetchUpdateResponse {
    switch result {
    case .success(let manifest):
      do {
        return .success(FetchUpdateSuccessRecord(
          isNew: true,
          isRollBackToEmbedded: false,
          manifest: try RawJSON(jsonObject: manifest)
        ))
      } catch {
        throw FetchUpdateException(error)
      }
    case .failure:
      return .noNew(FetchUpdateNoNewRecord(isNew: false, isRollBackToEmbedded: false))
    case .rollBackToEmbedded:
      return .noNew(FetchUpdateNoNewRecord(isNew: false, isRollBackToEmbedded: true))
    case .error(let error):
      throw FetchUpdateException(error)
    }
  }
}

/**
 * Exported module which provides to the JS runtime information about the currently running update
 * and updates state, along with methods to check for and download new updates, reload with the
 * newest downloaded update applied, and read/clear native log entries.
 *
 * Communicates with the updates hub (AppController in most apps, EXAppLoaderExpoUpdates in
 * Expo Go and legacy standalone apps) via EXUpdatesService, an internal module which is overridden
 * by EXUpdatesBinding, a scoped module, in Expo Go.
 */
@ExpoModule("ExpoUpdates")
public final class UpdatesModule: Module, UpdatesEventManagerObserver {
  /// Allows unit tests to inject a mock controller without mutating `AppController.sharedInstance`.
  internal var appControllerOverride: InternalAppControllerInterface?

  /// Allows unit tests to redirect log reads to an isolated log category.
  internal var logReaderFactory: () -> UpdatesLogReader = { UpdatesLogReader() }

  private var appController: InternalAppControllerInterface {
    return appControllerOverride ?? AppController.sharedInstance
  }

  /// Serializes async calls into `AppController` off the JavaScript thread, matching the 1.0 async queue.
  private static let controllerCallQueue = DispatchQueue(label: "expo.updates.module.callQueue")

  /// Snapshots the controller constants on the first constant read so all `@JS(.cached)` properties
  /// read from one snapshot instead of calling `getConstantsForModule()` once per property.
  /// Only the JavaScript thread reads it.
  private lazy var moduleConstants: UpdatesModuleConstants = {
    return appController.getConstantsForModule()
  }()

  @JS(.cached)
  var isEmergencyLaunch: Bool {
    return moduleConstants.emergencyLaunchException != nil
  }

  @JS(.cached)
  var emergencyLaunchReason: String? {
    return moduleConstants.emergencyLaunchException?.localizedDescription
  }

  @JS(.cached)
  var isEmbeddedLaunch: Bool {
    return moduleConstants.embeddedUpdate != nil &&
      moduleConstants.embeddedUpdate?.updateId == moduleConstants.launchedUpdate?.updateId
  }

  @JS(.cached)
  var isEnabled: Bool {
    return moduleConstants.isEnabled
  }

  @JS(.cached)
  var launchDuration: Double? {
    return moduleConstants.launchDuration
  }

  @JS(.cached)
  var isUsingEmbeddedAssets: Bool {
    return moduleConstants.isUsingEmbeddedAssets
  }

  @JS(.cached)
  var runtimeVersion: String {
    return moduleConstants.runtimeVersion ?? ""
  }

  @JS(.cached)
  var checkAutomatically: String {
    return moduleConstants.checkOnLaunch.asString
  }

  @JS(.cached)
  var channel: String {
    return moduleConstants.requestHeaders["expo-channel-name"] ?? ""
  }

  @JS("shouldDeferToNativeForAPIMethodAvailabilityInDevelopment", .cached)
  var shouldDeferToNativeInDevelopment: Bool {
    return moduleConstants.shouldDeferToNativeForAPIMethodAvailabilityInDevelopment ||
      UpdatesUtils.isNativeDebuggingEnabled()
  }

  @JS(.cached)
  var updateId: String? {
    return moduleConstants.launchedUpdate?.updateId.uuidString
  }

  @JS(.cached)
  var commitTime: Double? {
    guard let launchedUpdate = moduleConstants.launchedUpdate else {
      return nil
    }
    return floor(launchedUpdate.commitTime.timeIntervalSince1970 * 1000)
  }

  @JS(.cached)
  var manifest: RawJSON? {
    guard let rawManifest = moduleConstants.launchedUpdate?.manifest.rawManifestJSON() else {
      return nil
    }
    do {
      return try RawJSON(jsonObject: rawManifest)
    } catch {
      log.warn("ExpoUpdates: failed to serialize manifest to RawJSON: \(error)")
      return nil
    }
  }

  @JS(.cached)
  var localAssets: [String: String]? {
    return moduleConstants.assetFilesMap as? [String: String]
  }

  @JS(.cached)
  var initialContext: UpdatesStateContextRecord {
    return moduleConstants.initialContext.toRecord()
  }

  @JS
  func checkForUpdateAsync() async throws -> CheckForUpdateResponse {
    let controller = appController
    return try await withCheckedThrowingContinuation { continuation in
      Self.controllerCallQueue.async {
        controller.checkForUpdate { checkForUpdateResult in
          do {
            continuation.resume(returning: try CheckForUpdateResponse.from(checkForUpdateResult))
          } catch {
            continuation.resume(throwing: error)
          }
        } error: { error in
          continuation.resume(throwing: error)
        }
      }
    }
  }

  @JS
  func fetchUpdateAsync() async throws -> FetchUpdateResponse {
    let controller = appController
    return try await withCheckedThrowingContinuation { continuation in
      Self.controllerCallQueue.async {
        controller.fetchUpdate { fetchUpdateResult in
          do {
            continuation.resume(returning: try FetchUpdateResponse.from(fetchUpdateResult))
          } catch {
            continuation.resume(throwing: error)
          }
        } error: { error in
          continuation.resume(throwing: error)
        }
      }
    }
  }

  @JS(.concurrent)
  func readLogEntriesAsync(maxAge: Int) async -> RawJSON {
    // maxAge is in milliseconds, convert to seconds
    let reader = logReaderFactory()
    let entries: [String] = reader.getLogEntries(
      newerThan: Date(timeIntervalSinceNow: -TimeInterval(maxAge) / 1000)
    )
    return RawJSON("[\(entries.joined(separator: ","))]")
  }

  public func definition() -> ModuleDefinition {
    Events(
      EXUpdatesStateChangeEventName
    )

    OnStartObserving(EXUpdatesStateChangeEventName) {
      AppController.setUpdatesEventManagerObserver(self)
    }

    OnStopObserving(EXUpdatesStateChangeEventName) {
      AppController.removeUpdatesEventManagerObserver(self)
    }

    OnDestroy {
      AppController.removeUpdatesEventManagerObserver(self)
    }

    AsyncFunction("reload") { (options: ReloadScreenOptions?, promise: Promise) in
      self.appController.reloadScreenManager?.setConfiguration(options)
      self.appController.requestRelaunch {
        promise.resolve(nil)
      } error: { error in
        promise.reject(error)
      }
    }.runOnQueue(Self.controllerCallQueue)

    AsyncFunction("getExtraParamsAsync") { (promise: Promise) in
      self.appController.getExtraParams { extraParams in
        promise.resolve(extraParams)
      } error: { error in
        promise.reject(error)
      }
    }.runOnQueue(Self.controllerCallQueue)

    AsyncFunction("setExtraParamAsync") { (key: String, value: String?, promise: Promise) in
      self.appController.setExtraParam(key: key, value: value) {
        promise.resolve(nil)
      } error: { error in
        promise.reject(error)
      }
    }.runOnQueue(Self.controllerCallQueue)

    AsyncFunction("clearLogEntriesAsync") { (promise: Promise) in
      self.logReaderFactory().clearLogEntries { error in
        guard let error = error else {
          promise.resolve(nil)
          return
        }
        promise.reject(ClearLogEntriesException(error))
      }
    }.runOnQueue(Self.controllerCallQueue)

    Function("setUpdateURLAndRequestHeadersOverride") { (configOverride: UpdatesConfigOverrideParam?) in
      try self.appController.setUpdateURLAndRequestHeadersOverride(configOverride?.toUpdatesConfigOverride())
    }

    Function("setUpdateRequestHeadersOverride") { (requestHeaders: [String: String]?) in
      try self.appController.setUpdateRequestHeadersOverride(requestHeaders)
    }

    AsyncFunction("showReloadScreen") { (options: ReloadScreenOptions?) in
#if DEBUG
      if let reloadScreenManager = self.appController.reloadScreenManager {
        reloadScreenManager.setConfiguration(options)
        reloadScreenManager.show()
      }
#endif
    }.runOnQueue(.main)

    AsyncFunction("hideReloadScreen") {
#if DEBUG
      if let reloadScreenManager = self.appController.reloadScreenManager {
        reloadScreenManager.hide()
      }
#endif
    }.runOnQueue(.main)
  }

  public func onStateMachineContextEvent(context: UpdatesStateContext) {
    sendEvent(EXUpdatesStateChangeEventName, [
      "context": context.json
    ])
  }

  internal struct UpdatesConfigOverrideParam: Record {
    @Field var updateUrl: URL?
    @Field var requestHeaders: [String: String]

    func toUpdatesConfigOverride() -> UpdatesConfigOverride {
      return UpdatesConfigOverride(
        updateUrl: updateUrl,
        requestHeaders: requestHeaders
      )
    }
  }
}
