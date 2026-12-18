// Copyright 2026-present 650 Industries. All rights reserved.

import Foundation
@preconcurrency import ExpoModulesCore
@preconcurrency import React

@objc(EXWebViewScope)
final class WebViewScope: NSObject {
  private static let registrationLock = NSLock()
  private static var nextRegistrationOrder: UInt64 = 0

  @objc let websiteDataStoreIdentifier: UUID
  @objc let disallowSharedCookies: Bool = true
  let registrationOrder: UInt64
  private weak var appContext: AppContext?
  private let allowedLocalAssetPaths: Set<String>

  init(
    websiteDataStoreIdentifier: UUID,
    appContext: AppContext,
    allowedLocalAssetPaths: [String] = []
  ) {
    Self.registrationLock.lock()
    Self.nextRegistrationOrder += 1
    self.registrationOrder = Self.nextRegistrationOrder
    Self.registrationLock.unlock()

    self.websiteDataStoreIdentifier = websiteDataStoreIdentifier
    self.appContext = appContext
    self.allowedLocalAssetPaths = Set(
      allowedLocalAssetPaths.compactMap { Self.canonicalFilePath(fromPathOrURLString: $0) }
    )
    super.init()
  }

  private static func canonicalFilePath(fromPathOrURLString value: String) -> String? {
    guard !value.isEmpty else {
      return nil
    }
    let url: URL
    if let parsed = URL(string: value), parsed.isFileURL {
      url = parsed
    } else {
      url = URL(fileURLWithPath: value)
    }
    return canonicalFilePath(for: url)
  }

  private static func canonicalFilePath(for url: URL) -> String {
    return url.standardizedFileURL.resolvingSymlinksInPath().path
  }

  @objc
  func canAccessFileURL(_ url: URL) -> Bool {
    guard url.isFileURL else {
      return true
    }
    guard let appContext else {
      return false
    }
    if !allowedLocalAssetPaths.isEmpty && allowedLocalAssetPaths.contains(Self.canonicalFilePath(for: url)) {
      return true
    }
    return FileSystemUtilities.getInternalPathPermissions(appContext, for: url).contains(.read)
  }

#if DEBUG
  internal static func makeForTesting(
    storageScope: ExperienceStorageScope,
    allowedLocalAssetPaths: [String] = []
  ) -> (scope: WebViewScope, keepAlive: AnyObject) {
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
      appContext: appContext,
      allowedLocalAssetPaths: allowedLocalAssetPaths
    )
    return (scope, appContext)
  }
#endif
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
    guard observer.observe(surfacePresenter) else {
      return nil
    }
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
  private let scopeRegistrationOrder: UInt64
  private weak var surfacePresenter: RCTSurfacePresenterStub?
  private weak var previousMountingScope: WebViewScope?
  private lazy var proxy = WebViewSurfacePresenterObserverProxy(owner: self)
  private var isMounting = false
  private var isInvalidated = false

  init(scope: WebViewScope) {
    self.scope = scope
    self.scopeRegistrationOrder = scope.registrationOrder
  }

  @discardableResult
  func observe(_ surfacePresenter: RCTSurfacePresenterStub) -> Bool {
    if let existingObserver = Self.observersBySurfacePresenter.object(forKey: surfacePresenter),
      existingObserver !== self {
      if existingObserver.scopeRegistrationOrder > scopeRegistrationOrder {
        return false
      }
      existingObserver.invalidate()
    }
    Self.observersBySurfacePresenter.setObject(self, forKey: surfacePresenter)
    self.surfacePresenter = surfacePresenter
    surfacePresenter.add(proxy)
    return true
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

#if DEBUG
import UIKit

@MainActor
private final class MockSurfacePresenterStub: NSObject, @preconcurrency RCTSurfacePresenterStub {
  private(set) var observers: [Any] = []

  func add(_ observer: any RCTSurfacePresenterObserver) {
    observers.append(observer)
  }

  func remove(_ observer: any RCTSurfacePresenterObserver) {
    observers.removeAll { ($0 as AnyObject) === (observer as AnyObject) }
  }

  func createFabricSurface(forModuleName moduleName: String, initialProperties: [AnyHashable: Any]) -> RCTSurfaceProtocol {
    fatalError("Not used in tests")
  }

  func findComponentView(withTag_DO_NOT_USE_DEPRECATED tag: Int) -> UIView? {
    return nil
  }

  func synchronouslyUpdateView(onUIThread reactTag: NSNumber, props: [AnyHashable: Any]) {}
}

@MainActor
internal enum WebViewScopeTestSupport {
  static func exerciseObserverPrecedence(
    newerScope: WebViewScope,
    olderScope: WebViewScope
  ) -> (newerAttached: Bool, olderAttached: Bool, activeScopeDuringMount: WebViewScope?) {
    let presenter = MockSurfacePresenterStub()
    let newerObserver = WebViewSurfacePresenterObserver(scope: newerScope)
    let olderObserver = WebViewSurfacePresenterObserver(scope: olderScope)

    let newerAttached = newerObserver.observe(presenter)
    let olderAttached = olderObserver.observe(presenter)

    for case let observer as RCTSurfacePresenterObserver in presenter.observers {
      observer.willMountComponents?(withRootTag: 1)
    }
    let activeScopeDuringMount = WebViewScopeRegistry.currentScopeForNewViews
    for case let observer as RCTSurfacePresenterObserver in presenter.observers {
      observer.didMountComponents?(withRootTag: 1)
    }

    newerObserver.invalidate()
    olderObserver.invalidate()
    return (newerAttached, olderAttached, activeScopeDuringMount)
  }

  static func registerWebViewScopeProvider() {
    EXWebViewScopeTestSupport.registerWebViewScopeProvider()
  }

  static func providerSnapshotOnCurrentThread() -> [String: Any] {
    return EXWebViewScopeTestSupport.providerSnapshot(for: URL(fileURLWithPath: "/etc/passwd"))
  }

  nonisolated static func providerSnapshot(testingFileURL url: URL) -> [String: Any] {
    return EXWebViewScopeTestSupport.providerSnapshot(for: url)
  }

  static func dataStorePropertiesFromProvider() -> [String: Any] {
    return EXWebViewScopeTestSupport.dataStorePropertiesFromProvider()
  }

  static func sanitizedReadAccessURL(fileURL: URL, allowingReadAccessToURL: String?) -> URL {
    return EXWebViewScopeTestSupport.sanitizedReadAccessURL(forFileURL: fileURL, allowingReadAccessToURL: allowingReadAccessToURL)
  }

  static func sanitizedHTMLBaseURL(_ baseURL: URL?) -> URL? {
    return EXWebViewScopeTestSupport.sanitizedHTMLBaseURL(baseURL)
  }

  static func normalizedScopedFileURL(_ url: URL) -> URL? {
    return EXWebViewScopeTestSupport.normalizedScopedFileURL(url)
  }

  static func visitBlockedFileSource(urlString: String) -> [String: Any] {
    return EXWebViewScopeTestSupport.visitBlockedFileSource(withURLString: urlString)
  }

  static func decidePolicyForFileNavigation(url: URL) -> [String: Any] {
    return EXWebViewScopeTestSupport.decidePolicyForFileNavigation(with: url)
  }

  static func isSharedCookiesEffectiveWhenEnabled() -> Bool {
    return EXWebViewScopeTestSupport.isSharedCookiesEffectiveWhenEnabled()
  }
}
#endif
