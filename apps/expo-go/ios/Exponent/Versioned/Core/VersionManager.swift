// Copyright 2023-present 650 Industries. All rights reserved.

import React
import ExpoModulesCore
import EXManifests

/**
 Manages the React Native app opened in Expo Go. As opposed to ``EXReactAppManager``,
 this manager is versioned and used by them under the hood like an adapter.
 */
@objc(EXVersionManager)
final class VersionManager: EXVersionManagerObjC {
  var appContext: AppContext?
  var legacyModuleRegistry: EXModuleRegistry?
  private var webViewScope: WebViewScope?
  private var webViewSurfacePresenterObserver: WebViewSurfacePresenterObserver?

  let params: [AnyHashable: Any]

  let manifest: Manifest

  @objc
  override init(
    params: [AnyHashable: Any],
    manifest: Manifest,
    fatalHandler: @escaping (Error?) -> Void,
    logFunction: @escaping RCTLogFunction,
    logThreshold: RCTLogLevel
  ) {
    self.params = params
    self.manifest = manifest

    configureReact(
      fatalHandler: fatalHandler,
      logFunction: logFunction,
      logThreshold: logThreshold
    )
    super.init(params: params, manifest: manifest, fatalHandler: fatalHandler, logFunction: logFunction, logThreshold: logThreshold)
  }

  @objc
  override func createExpoGoAppContext() -> AppContext {
    return getOrCreateAppContext()
  }

  @objc
  override func createFileRequestHandler() -> RCTFileRequestHandler {
    return createScopedFileRequestHandler(appContext: getOrCreateAppContext())
  }

  private func getOrCreateAppContext() -> AppContext {
    if let appContext {
      return appContext
    }

    let legacyModuleRegistry = createLegacyModuleRegistry(params: params, manifest: manifest)
    let localAssetPaths = localAssetPaths()
    let config = createAppContextConfig(localAssetPaths: localAssetPaths)
    let appContext = AppContext(
      legacyModuleRegistry: legacyModuleRegistry,
      config: config
    )

    self.appContext = appContext
    self.legacyModuleRegistry = legacyModuleRegistry

    // The default ConstantsProvider returns "bare" for `executionEnvironment`, Expo Go
    // needs "storeClient" and the loaded app's manifest, which EXConstantsBinding provides.
    appContext.constants = EXConstantsBinding(params: params)

    registerExpoModules(appContext)

    let webViewDataStoreIdentifier = params["webViewDataStoreIdentifier"] as? UUID
      ?? ExperienceStorageScope.webViewDataStoreIdentifier(forScopeKey: manifest.scopeKey())
    let scope = WebViewScope(
      websiteDataStoreIdentifier: webViewDataStoreIdentifier,
      appContext: appContext,
      allowedLocalAssetPaths: localAssetPaths
    )
    self.webViewScope = scope
    DispatchQueue.main.async {
      WebViewScopeRegistry.setLastRegisteredScope(scope)
    }

    return appContext
  }

  @objc
  override func observeWebViewMounting(_ hostWrapper: ExpoHostWrapper) {
    DispatchQueue.main.async { [weak self, weak hostWrapper] in
      guard let self, let hostWrapper, let scope = self.webViewScope else {
        return
      }
      WebViewScopeRegistry.setLastRegisteredScope(scope)
      self.webViewSurfacePresenterObserver = WebViewScopeRegistry.observe(hostWrapper: hostWrapper, scope: scope)
    }
  }

  /**
   Invalidates the app context when the bridge is about to be rebuilt.
   */
  override func invalidate() {
    let observer = webViewSurfacePresenterObserver
    let scope = webViewScope
    webViewSurfacePresenterObserver = nil
    webViewScope = nil
    if observer != nil || scope != nil {
      let cleanup = {
        MainActor.assumeIsolated {
          observer?.invalidate()
          WebViewScopeRegistry.clearLastRegisteredScope(ifMatching: scope)
        }
      }
      if Thread.isMainThread {
        cleanup()
      } else {
        DispatchQueue.main.async(execute: cleanup)
      }
    }
    appContext = nil
    super.invalidate()
  }

  /**
   Returns a list of bridge modules to register when the bridge initializes.
   */
  @objc
  override func extraModules() -> [Any] {
    self.appContext = nil
    let appContext = getOrCreateAppContext()

    guard let legacyModuleRegistry else {
      fatalError("Legacy modules should have been initialized")
    }

    let modules: [Any] = [
      EXAppState(),
      EXDisabledDevLoadingView(),

      // Adding the way to access the module registry from RCTBridgeModules.
      EXModuleRegistryHolderReactModule(moduleRegistry: legacyModuleRegistry),

    ]

    return modules + super.extraModules()
  }

  /**
   Registers Expo modules that are not generated in ``ExpoModulesProvider``, but are necessary for Expo Go apps.
   */
  private func registerExpoModules(_ appContext: AppContext) {
    guard let kernelServices = params["services"] as? [AnyHashable: Any] else {
      log.error("Unable to register Expo modules, the app context or kernel services is unavailable")
      return
    }
    appContext.moduleRegistry.register(module: ExpoGoModule(appContext: appContext, manifest: manifest), name: nil)
    appContext.moduleRegistry.register(module: SnackDirectTransport(appContext: appContext), name: nil)

    guard let updatesKernelService = kernelServices["EXUpdatesManager"] as? UpdatesBindingDelegate else {
      log.error("Unable to register Expo modules, the app context or kernel services is unavailable")
      return
    }

    // prevent override of this module with the UpdatesModule in the expo-updates package
    appContext.moduleRegistry.register(module: ExpoGoExpoUpdatesModule(
      appContext: appContext,
      updatesKernelService: updatesKernelService,
      scopeKey: manifest.scopeKey()
    ), name: nil, preventModuleOverriding: true)

    // Override expo-notifications modules
    registerExpoNotificationsModules(appContext)
  }

  private func registerExpoNotificationsModules(_ appContext: AppContext) {
    let modules: [Module] = [
      ExpoGoNotificationsCategoriesModule(appContext: appContext, scopeKey: manifest.scopeKey()),
      ExpoGoNotificationsEmitterModule(appContext: appContext, scopeKey: manifest.scopeKey()),
      ExpoGoNotificationsHandlerModule(appContext: appContext, scopeKey: manifest.scopeKey()),
      ExpoGoNotificationsPresentationModule(appContext: appContext, scopeKey: manifest.scopeKey()),
      ExpoGoNotificationsSchedulerModule(appContext: appContext, scopeKey: manifest.scopeKey()),
      ExpoGoNotificationsServerRegistrationModule(appContext: appContext, scopeKey: manifest.scopeKey())
    ]
    for module in modules {
      appContext.moduleRegistry.register(module: module, name: nil, preventModuleOverriding: true)
    }
  }

  private func localAssetPaths() -> [String] {
    let updatesKernelService = (params["services"] as? [AnyHashable: Any])?["EXUpdatesManager"] as? UpdatesBindingDelegate
    return updatesKernelService?.assetFilesMapForScopeKey(manifest.scopeKey())?.values.compactMap { $0 as? String } ?? []
  }

  private func createAppContextConfig(localAssetPaths: [String]) -> AppContextConfig {
    guard let fileSystemDirectories = params["fileSystemDirectories"] as? [AnyHashable: Any],
      let documentDirectory = fileSystemDirectories["documentDirectory"] as? String,
      let cacheDirectory = fileSystemDirectories["cachesDirectory"] as? String,
      let applicationSupportDirectory = fileSystemDirectories["applicationSupportDirectory"] as? String,
      let temporaryDirectory = fileSystemDirectories["temporaryDirectory"] as? String else {
      fatalError("Missing file system directories in the params")
    }
    guard let userDefaults = params["userDefaults"] as? UserDefaults else {
      fatalError("Missing user defaults in the params")
    }
    guard let keychainServicePrefix = params["keychainServicePrefix"] as? String else {
      fatalError("Missing keychain service prefix in the params")
    }
    return AppContextConfig(
      scopedDocumentDirectory: URL(fileURLWithPath: documentDirectory, isDirectory: true),
      cacheDirectory: URL(fileURLWithPath: cacheDirectory, isDirectory: true),
      applicationSupportDirectory: URL(fileURLWithPath: applicationSupportDirectory, isDirectory: true),
      temporaryDirectory: URL(fileURLWithPath: temporaryDirectory, isDirectory: true),
      userDefaults: userDefaults,
      keychainServicePrefix: keychainServicePrefix,
      readOnlyFiles: localAssetPaths.compactMap { URL(string: $0) }.filter(\.isFileURL)
    )
  }
}

/**
 Configures some React Native global options.
 */
private func configureReact(
  fatalHandler: @escaping (Error?) -> Void,
  logFunction: @escaping RCTLogFunction,
  logThreshold: RCTLogLevel
) {
  RCTSetFatalHandler(fatalHandler)
  RCTSetLogThreshold(logThreshold)
  RCTSetLogFunction(logFunction)
}

/**
 Creates a module registry for legacy Expo modules.
 */
private func createLegacyModuleRegistry(params: [AnyHashable: Any], manifest: Manifest) -> EXModuleRegistry {
  guard let singletonModules = params["singletonModules"] as? Set<AnyHashable> else {
    fatalError("Singleton modules param cannot be cast to Set<AnyHashable>")
  }
  let moduleRegistryProvider = ModuleRegistryProvider(singletonModules: singletonModules)
  let moduleRegistryAdapter = EXScopedModuleRegistryAdapter(moduleRegistryProvider: moduleRegistryProvider)

  moduleRegistryProvider.moduleRegistryDelegate = EXScopedModuleRegistryDelegate(params: params)

  return moduleRegistryAdapter.moduleRegistry(
    forParams: params,
    forExperienceStableLegacyId: manifest.stableLegacyId(),
    scopeKey: manifest.scopeKey(),
    manifest: manifest,
    withKernelServices: params["services"] as? [AnyHashable: Any]
  )
}
