//  Copyright © 2019 650 Industries. All rights reserved.

import SwiftUI
import ExpoModulesCore
import EXUpdatesInterface

internal class EnabledUpdatesStateChangeSubscription: UpdatesStateChangeSubscription {
  private let subscriptionId: String

  required init(_ subscriptionId: String) {
    self.subscriptionId = subscriptionId
  }

  func remove() {
    if let updatesController = AppController.sharedInstance as? EnabledAppController {
      updatesController.unsubscribeFromUpdatesStateChanges(subscriptionId)
    }
  }

  func getContext() -> Any? {
    if let updatesController = AppController.sharedInstance as? EnabledAppController {
      return updatesController.getNativeInterfaceContext()
    }
    return nil
  }
}

/**
 * Updates controller for applications that have updates enabled and properly-configured.
 */
public class EnabledAppController: InternalAppControllerInterface, UpdatesInterface, StartupProcedureDelegate {
  public weak var delegate: AppControllerDelegate?
  public var reloadScreenManager: Reloadable? = ReloadScreenManager()

  internal var config: UpdatesConfig
  private let database: UpdatesDatabase

  public let updatesDirectory: URL? // internal for E2E test
  private let updatesDirectoryInternal: URL
  private let controllerQueue = DispatchQueue(label: "expo.controller.ControllerQueue")
  public let isActiveController = true
  public private(set) var isStarted = false
  private var startupStartTime: DispatchTime?
  private var startupEndTime: DispatchTime?

  private var launchDuration: Double? {
    return startupStartTime.let({ start in
      startupEndTime.let { end in
        Double(end.uptimeNanoseconds - start.uptimeNanoseconds) / 1_000_000
      }
    })
  }

  private let stateMachine: UpdatesStateMachine

  private var selectionPolicy: SelectionPolicy {
    return SelectionPolicyFactory.filterAwarePolicy(
      withRuntimeVersion: config.runtimeVersion,
      config: config,
      embeddedUpdateId: getEmbeddedUpdate()?.updateId
    )
  }

  private let logger = UpdatesLogger()

  public let eventManager: UpdatesEventManager

  // Assigned on the main thread in `start()` and read from whatever thread a native consumer of
  // `UpdatesInterface` happens to be on, so the reference is synchronized, not just nil-checked.
  private let startupProcedureStorage = Mutex<StartupProcedure?>(nil)
  private var startupProcedure: StartupProcedure? {
    get { startupProcedureStorage.withLock { $0 } }
    set { startupProcedureStorage.withLock { $0 = newValue } }
  }

  public func launchAssetUrl() -> URL? {
    return startupProcedure?.launchAssetUrl()
  }

  required init(config: UpdatesConfig, database: UpdatesDatabase, updatesDirectory: URL) {
    self.config = config
    self.database = database
    self.updatesDirectoryInternal = updatesDirectory
    self.updatesDirectory = updatesDirectory
    self.logger.info(message: "AppController sharedInstance created")
    self.eventManager = QueueUpdatesEventManager(logger: logger)
    self.stateMachine = UpdatesStateMachine(logger: self.logger, eventManager: self.eventManager, validUpdatesStateValues: Set(UpdatesStateValue.allCases))
  }

  public func start() {
    precondition(!isStarted, "AppController:start should only be called once per instance")

    isStarted = true
    startupStartTime = DispatchTime.now()

    purgeUpdatesLogsOlderThanOneDay()

    if !self.config.hasUpdatesOverride {
      UpdatesBuildData.ensureBuildDataIsConsistentAsync(database: database, config: self.config, logger: logger)
    }

    let procedure = StartupProcedure(
      database: self.database,
      config: self.config,
      selectionPolicy: self.selectionPolicy,
      controllerQueue: self.controllerQueue,
      updatesDirectory: self.updatesDirectoryInternal,
      logger: self.logger
    )
    procedure.delegate = self
    startupProcedure = procedure
    stateMachine.queueExecution(stateMachineProcedure: procedure)
  }

  public func onEventListenerStartObserving() {
    stateMachine.sendContextToJS()
  }

  // MARK: - StartupProcedureDelegate

  func startupProcedureDidLaunch(_ startupProcedure: StartupProcedure) {
    startupEndTime = DispatchTime.now()

    delegate.let { _ in
      DispatchQueue.main.async { [weak self] in
        if let strongSelf = self {
          strongSelf.delegate?.appController(strongSelf, didStartWithSuccess: strongSelf.startupProcedure?.launchAssetUrl() != nil)
        }
      }
    }
  }

  func startupProcedure(_ startupProcedure: StartupProcedure, errorRecoveryDidRequestRelaunchWithCompletion completion: @escaping (Error?, Bool) -> Void) {
    let procedure = RelaunchProcedure(
      database: self.database,
      config: self.config,
      selectionPolicy: self.selectionPolicy,
      controllerQueue: self.controllerQueue,
      updatesDirectory: self.updatesDirectoryInternal,
      logger: self.logger,
      shouldRunReaper: false,
      triggerReloadCommandListenersReason: "Relaunch after fatal error",
      reloadScreenManager: self.reloadScreenManager
    ) {
      return self.startupProcedure?.launchedUpdate()
    } setLauncher: { newLauncher in
      self.startupProcedure?.setLauncher(newLauncher)
    } requestStartErrorMonitoring: {
      self.startupProcedure?.requestStartErrorMonitoring()
    } successBlock: {
      completion(nil, true)
    } errorBlock: { error in
      completion(error, false)
    }

    stateMachine.queueExecution(stateMachineProcedure: procedure)
  }

  public func requestRelaunch(
    success successBlockArg: @escaping () -> Void,
    error errorBlockArg: @escaping (_ error: Exception) -> Void
  ) {
    let procedure = RelaunchProcedure(
      database: self.database,
      config: self.config,
      selectionPolicy: self.selectionPolicy,
      controllerQueue: self.controllerQueue,
      updatesDirectory: self.updatesDirectoryInternal,
      logger: self.logger,
      shouldRunReaper: true,
      triggerReloadCommandListenersReason: "Requested by JavaScript - Updates.reloadAsync()",
      reloadScreenManager: self.reloadScreenManager
    ) {
      return self.startupProcedure?.launchedUpdate()
    } setLauncher: { newLauncher in
      self.startupProcedure?.setLauncher(newLauncher)
    } requestStartErrorMonitoring: {
      self.startupProcedure?.requestStartErrorMonitoring()
    } successBlock: {
      successBlockArg()
    } errorBlock: { error in
      errorBlockArg(error)
    }

    stateMachine.queueExecution(stateMachineProcedure: procedure)
  }

  // MARK: - UpdatesInterface

  // Subscribed from the module-registry thread, iterated on the state machine's queue. Listeners are
  // notified off a snapshot, so one must stay safe to call after it unsubscribes.
  private let stateChangeListeners = Mutex<[String: any UpdatesStateChangeListener]>([:])

  public func subscribeToUpdatesStateChanges(_ listener: any UpdatesStateChangeListener) -> UpdatesStateChangeSubscription {
    let subscriptionId = UUID().uuidString
    let subscription = EnabledUpdatesStateChangeSubscription(subscriptionId)

    stateChangeListeners.withLock { $0[subscriptionId] = listener }
    return subscription
  }

  internal func unsubscribeFromUpdatesStateChanges(_ subscriptionId: String) {
    stateChangeListeners.withLock { $0.removeValue(forKey: subscriptionId) }
  }

  internal func stateChangeListenersSnapshot() -> [any UpdatesStateChangeListener] {
    return stateChangeListeners.withLock { Array($0.values) }
  }

  internal func getNativeInterfaceContext() -> UpdatesNativeInterfaceStateContext {
    return stateMachine.context.nativeInterfaceContext
  }

  public var runtimeVersion: String? {
    return config.runtimeVersion
  }

  public var updateURL: URL? {
    return config.updateUrl
  }

  public var requestHeaders: [String : String]? {
    return config.requestHeaders
  }

  // The controller is registered before `start()` assigns `startupProcedure`, so a native consumer
  // can read this first. `isStarted` can't guard it — that is set before the assignment.
  public var launchedUpdateId: UUID? {
    return startupProcedure?.launchedUpdate()?.updateId
  }

  public var embeddedUpdateId: UUID? {
    return getEmbeddedUpdate()?.updateId
  }

  public var launchAssetPath: String? {
    return startupProcedure?.launchAssetUrl()?.relativePath
  }

  public var isEnabled: Bool = true

  // MARK: - Internal

  private func purgeUpdatesLogsOlderThanOneDay() {
    UpdatesUtils.purgeUpdatesLogsOlderThanOneDay(logger: logger)
  }

  // MARK: - JS API

  public func getConstantsForModule() -> UpdatesModuleConstants {
    return UpdatesModuleConstants(
      launchedUpdate: startupProcedure?.launchedUpdate(),
      launchDuration: launchDuration,
      embeddedUpdate: getEmbeddedUpdate(),
      emergencyLaunchException: startupProcedure?.emergencyLaunchException,
      isEnabled: true,
      isUsingEmbeddedAssets: startupProcedure?.isUsingEmbeddedAssets() ?? true,
      runtimeVersion: self.config.runtimeVersion,
      checkOnLaunch: self.config.checkOnLaunch,
      requestHeaders: self.config.requestHeaders,
      assetFilesMap: startupProcedure?.assetFilesMap(),
      shouldDeferToNativeForAPIMethodAvailabilityInDevelopment: false,
      initialContext: stateMachine.context
    )
  }

  public func checkForUpdate(
    success successBlockArg: @escaping (_ checkForUpdateResult: CheckForUpdateResult) -> Void,
    error errorBlockArg: @escaping (_ error: Exception) -> Void
  ) {
    let procedure = CheckForUpdateProcedure(
      database: self.database,
      config: self.config,
      selectionPolicy: self.selectionPolicy,
      logger: self.logger,
      updatesDirectory: self.updatesDirectoryInternal
    ) {
      return self.startupProcedure?.launchedUpdate()
    } successBlock: { checkForUpdateResult in
      successBlockArg(checkForUpdateResult)
    } errorBlock: { error in
      errorBlockArg(error)
    }
    self.stateMachine.queueExecution(stateMachineProcedure: procedure)
  }

  public func fetchUpdate(
    success successBlockArg: @escaping (_ fetchUpdateResult: FetchUpdateResult) -> Void,
    error errorBlockArg: @escaping (_ error: Exception) -> Void
  ) {
    let procedure = FetchUpdateProcedure(
      database: self.database,
      config: self.config,
      selectionPolicy: self.selectionPolicy,
      controllerQueue: self.controllerQueue,
      updatesDirectory: self.updatesDirectoryInternal,
      logger: self.logger
    ) {
      return self.startupProcedure?.launchedUpdate()
    } successBlock: { fetchUpdateResult in
      successBlockArg(fetchUpdateResult)
    } errorBlock: { error in
      errorBlockArg(error)
    }
    self.stateMachine.queueExecution(stateMachineProcedure: procedure)
  }

  public func getExtraParams(
    success successBlockArg: @escaping (_ extraParams: [String: String]?) -> Void,
    error errorBlockArg: @escaping (_ error: Exception) -> Void
  ) {
    self.database.databaseQueue.async {
      do {
        successBlockArg(try self.database.extraParams(withScopeKey: self.config.scopeKey))
      } catch {
        errorBlockArg(UnexpectedException(error))
      }
    }
  }

  public func setExtraParam(
    key: String,
    value: String?,
    success successBlockArg: @escaping () -> Void,
    error errorBlockArg: @escaping (_ error: Exception) -> Void
  ) {
    self.database.databaseQueue.async {
      do {
        try self.database.setExtraParam(key: key, value: value, withScopeKey: self.config.scopeKey)
        successBlockArg()
      } catch {
        errorBlockArg(UnexpectedException(error))
      }
    }
  }

  public func getEmbeddedUpdate() -> Update? {
    return EmbeddedAppLoader.embeddedManifest(withConfig: self.config, database: self.database)
  }

  public func setUpdateURLAndRequestHeadersOverride(_ configOverride: UpdatesConfigOverride?) throws {
    if !config.disableAntiBrickingMeasures {
      throw NotAllowedAntiBrickingMeasuresException()
    }
    if let updateUrl = configOverride?.updateUrl, !UpdatesConfig.isValidUpdateUrl(updateUrl) {
      throw UpdatesConfigError.ExpoUpdatesConfigInvalidURLError(updateUrl.absoluteString)
    }
    let newConfig = try UpdatesConfig.config(fromConfig: self.config, configOverride: configOverride)
    UpdatesConfigOverride.save(configOverride: configOverride)
    self.config = newConfig
  }

  public func setUpdateRequestHeadersOverride(_ requestHeaders: [String: String]?) throws {
    if !UpdatesConfig.isValidRequestHeadersOverride(
      originalEmbeddedRequestHeaders: config.originalEmbeddedRequestHeaders,
      requestHeadersOverride: requestHeaders
    ) {
      throw InvalidRequestHeadersOverrideException(requestHeaders)
    }
    let pendingOverride = UpdatesConfigOverride(
      updateUrl: UpdatesConfigOverride.load()?.updateUrl,
      requestHeaders: requestHeaders
    )
    let finalOverride = (pendingOverride.updateUrl != nil || pendingOverride.requestHeaders != nil) ? pendingOverride : nil
    let newConfig = try UpdatesConfig.config(fromConfig: self.config, configOverride: finalOverride)
    UpdatesConfigOverride.save(configOverride: finalOverride)
    self.config = newConfig
  }
}
