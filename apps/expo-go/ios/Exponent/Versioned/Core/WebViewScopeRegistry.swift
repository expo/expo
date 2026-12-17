// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation
@preconcurrency import ExpoModulesCore
@preconcurrency import React

@objc(EXWebViewScope)
final class WebViewScope: NSObject {
  @objc let websiteDataStoreIdentifier: UUID
  @objc let disallowSharedCookies: Bool = true
  private weak var appContext: AppContext?

  init(websiteDataStoreIdentifier: UUID, appContext: AppContext) {
    self.websiteDataStoreIdentifier = websiteDataStoreIdentifier
    self.appContext = appContext
    super.init()
  }

  @objc
  func canAccessFileURL(_ url: URL) -> Bool {
    guard url.isFileURL else {
      return true
    }
    guard let appContext else {
      return false
    }
    return FileSystemUtilities.getInternalPathPermissions(appContext, for: url).contains(.read)
  }

  @objc
  func canAllowReadAccessToURL(_ url: URL) -> Bool {
    guard url.isFileURL else {
      return true
    }
    guard let appContext else {
      return false
    }
    return FileSystemUtilities.getInternalPathPermissions(appContext, for: url).contains(.read)
  }

  internal static func makeForTesting(storageScope: ExperienceStorageScope) -> (scope: WebViewScope, keepAlive: AnyObject) {
    let config = AppContextConfig(
      scopedDocumentDirectory: URL(fileURLWithPath: storageScope.documentDirectory, isDirectory: true),
      cacheDirectory: URL(fileURLWithPath: storageScope.cachesDirectory, isDirectory: true),
      applicationSupportDirectory: URL(fileURLWithPath: storageScope.applicationSupportDirectory, isDirectory: true),
      temporaryDirectory: URL(fileURLWithPath: storageScope.temporaryDirectory, isDirectory: true),
      userDefaults: storageScope.userDefaults,
      keychainServicePrefix: storageScope.keychainServicePrefix
    )
    let appContext = AppContext(config: config)
    let scope = WebViewScope(
      websiteDataStoreIdentifier: storageScope.webViewDataStoreIdentifier,
      appContext: appContext
    )
    return (scope, appContext)
  }
}

/// Tracks which Expo Go experience is currently mounting Fabric component views on the main thread
/// so shared `RNCWebView` instances can capture their `WKWebsiteDataStore` identifier and file policy.
@MainActor
@objc(EXWebViewScopeRegistry)
final class WebViewScopeRegistry: NSObject {
  private static var mountingScope: WebViewScope?
  private static weak var lastRegisteredScope: WebViewScope?

  @objc
  static var currentScopeForNewViews: WebViewScope? {
    return mountingScope ?? lastRegisteredScope
  }

  @objc
  static func setLastRegisteredScope(_ scope: WebViewScope?) {
    lastRegisteredScope = scope
  }

  @objc
  static func clearLastRegisteredScope(ifMatching scope: WebViewScope?) {
    guard let scope else {
      return
    }
    if lastRegisteredScope === scope {
      lastRegisteredScope = nil
    }
  }

  @discardableResult
  static func observe(hostWrapper: ExpoHostWrapper, scope: WebViewScope) -> WebViewSurfacePresenterObserver? {
    guard let surfacePresenter = hostWrapper.surfacePresenter() else {
      return nil
    }
    let observer = WebViewSurfacePresenterObserver(scope: scope)
    observer.observe(surfacePresenter)
    return observer
  }

  internal static func pushMountingScope(_ scope: WebViewScope) -> WebViewScope? {
    let previous = mountingScope
    mountingScope = scope
    return previous
  }

  internal static func popMountingScope(previous: WebViewScope?) {
    mountingScope = previous
  }
}

@MainActor
final class WebViewSurfacePresenterObserver {
  private static let observersBySurfacePresenter = NSMapTable<AnyObject, WebViewSurfacePresenterObserver>.weakToWeakObjects()

  private weak var scope: WebViewScope?
  private weak var surfacePresenter: RCTSurfacePresenterStub?
  private weak var previousMountingScope: WebViewScope?
  private lazy var proxy = WebViewSurfacePresenterObserverProxy(owner: self)
  private var isMounting = false
  private var isInvalidated = false

  init(scope: WebViewScope) {
    self.scope = scope
  }

  func observe(_ surfacePresenter: RCTSurfacePresenterStub) {
    if let existingObserver = Self.observersBySurfacePresenter.object(forKey: surfacePresenter),
      existingObserver !== self {
      existingObserver.invalidate()
    }
    Self.observersBySurfacePresenter.setObject(self, forKey: surfacePresenter)
    self.surfacePresenter = surfacePresenter
    surfacePresenter.add(proxy)
  }

  func invalidate() {
    guard !isInvalidated else {
      return
    }
    isInvalidated = true
    if isMounting {
      isMounting = false
      WebViewScopeRegistry.popMountingScope(previous: previousMountingScope)
      previousMountingScope = nil
    }
    if let surfacePresenter {
      if Self.observersBySurfacePresenter.object(forKey: surfacePresenter) === self {
        Self.observersBySurfacePresenter.removeObject(forKey: surfacePresenter)
      }
      surfacePresenter.remove(proxy)
      self.surfacePresenter = nil
    }
  }

  private var isActiveObserver: Bool {
    guard !isInvalidated else {
      return false
    }
    guard let surfacePresenter else {
      return true
    }
    return Self.observersBySurfacePresenter.object(forKey: surfacePresenter) === self
  }

  fileprivate func willMountComponents(withRootTag rootTag: Int) {
    guard isActiveObserver, let scope else {
      return
    }
    isMounting = true
    previousMountingScope = WebViewScopeRegistry.pushMountingScope(scope)
  }

  fileprivate func didMountComponents(withRootTag rootTag: Int) {
    guard isMounting else {
      return
    }
    isMounting = false
    let previous = previousMountingScope
    previousMountingScope = nil
    WebViewScopeRegistry.popMountingScope(previous: previous)
  }
}

@MainActor
private final class WebViewSurfacePresenterObserverProxy: NSObject, @preconcurrency RCTSurfacePresenterObserver {
  private weak var owner: WebViewSurfacePresenterObserver?

  init(owner: WebViewSurfacePresenterObserver) {
    self.owner = owner
    super.init()
  }

  func willMountComponents(withRootTag rootTag: Int) {
    owner?.willMountComponents(withRootTag: rootTag)
  }

  func didMountComponents(withRootTag rootTag: Int) {
    owner?.didMountComponents(withRootTag: rootTag)
  }
}
