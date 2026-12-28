import XCTest
import Foundation
@testable import Expo_Go

final class WebViewScopeTests: XCTestCase {
  func testWebViewDataStoreIdentifierDerivation() {
    let scopes = ["", "@expo/project", "@expo/proj🚀", "https://u.expo.dev/project"]
    var identifiers: [String: UUID] = [:]

    for scope in scopes {
      let first = ExperienceStorageScope.webViewDataStoreIdentifier(forScopeKey: scope)
      let second = ExperienceStorageScope.webViewDataStoreIdentifier(forScopeKey: scope)
      XCTAssertEqual(first, second)
      XCTAssertNotEqual(first.uuidString, "00000000-0000-0000-0000-000000000000")

      let bytes = first.uuid
      XCTAssertEqual(bytes.6 & 0xF0, 0x50, "UUID should encode version 5")
      XCTAssertEqual(bytes.8 & 0xC0, 0x80, "UUID should encode RFC 4122 variant 1")

      identifiers[scope] = first
    }

    XCTAssertEqual(Set(identifiers.values).count, scopes.count)
  }

  func testWebViewScopeFileAccessPolicy() throws {
    let suffix = UUID().uuidString
    let scopeKeyA = "@test/webview-scope-a-\(suffix)"
    let scopeKeyB = "@test/webview-scope-b-\(suffix)"
    let storageA = ExperienceStorageScope(scopeKey: scopeKeyA)
    let storageB = ExperienceStorageScope(scopeKey: scopeKeyB)

    let fm = FileManager.default
    let cleanupPaths = [
      storageA.documentDirectory,
      storageA.cachesDirectory,
      storageA.applicationSupportDirectory,
      storageA.temporaryDirectory,
      storageB.documentDirectory
    ]
    addTeardownBlock {
      for path in cleanupPaths {
        try? fm.removeItem(atPath: path)
      }
    }

    for path in cleanupPaths {
      try fm.createDirectory(atPath: path, withIntermediateDirectories: true)
    }

    let (scopeA, keepAliveA) = WebViewScope.makeForTesting(storageScope: storageA)

    // Non-file URLs remain allowed.
    for nonFileURLString in ["https://expo.dev", "about:blank", "data:text/html,<h1>Hi</h1>"] {
      let url = URL(string: nonFileURLString)!
      XCTAssertTrue(scopeA.canAccessFileURL(url))
    }

    // Own scoped directories and app bundle are allowed.
    let allowedURLs = [
      URL(fileURLWithPath: storageA.documentDirectory).appendingPathComponent("index.html"),
      URL(fileURLWithPath: storageA.cachesDirectory).appendingPathComponent("cache.html"),
      URL(fileURLWithPath: storageA.applicationSupportDirectory).appendingPathComponent("data.html"),
      URL(fileURLWithPath: storageA.temporaryDirectory).appendingPathComponent("tmp.html"),
      Bundle.main.bundleURL,
      Bundle.main.bundleURL.appendingPathComponent("Info.plist")
    ]
    for url in allowedURLs {
      XCTAssertTrue(scopeA.canAccessFileURL(url), "Expected allowed file URL: \(url.path)")
    }

    // Peer project, parent container, home directory, root, and .. escapes are denied.
    let experienceDataParent = URL(fileURLWithPath: storageA.documentDirectory)
      .deletingLastPathComponent()
      .deletingLastPathComponent()
    let peerSecretURL = URL(fileURLWithPath: storageB.documentDirectory).appendingPathComponent("secret.html")
    let dotDotEscapeURL = URL(
      fileURLWithPath: storageA.documentDirectory + "/../../@test/webview-scope-b-\(suffix)/secret.html"
    )
    let deniedURLs = [
      peerSecretURL,
      experienceDataParent,
      URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true),
      URL(fileURLWithPath: "/"),
      dotDotEscapeURL
    ]
    for url in deniedURLs {
      XCTAssertFalse(scopeA.canAccessFileURL(url), "Expected denied file URL: \(url.path)")
    }

    // Symlink escape inside own document directory pointing to peer project is denied.
    try Data("secret".utf8).write(to: peerSecretURL)
    let symlinkURL = URL(fileURLWithPath: storageA.documentDirectory).appendingPathComponent("peer-link")
    try fm.createSymbolicLink(at: symlinkURL, withDestinationURL: URL(fileURLWithPath: storageB.documentDirectory))
    let symlinkTargetFileURL = symlinkURL.appendingPathComponent("secret.html")
    XCTAssertFalse(scopeA.canAccessFileURL(symlinkURL))
    XCTAssertFalse(scopeA.canAccessFileURL(symlinkTargetFileURL))

    // Published update assets in shared .expo-internal require an exact-file allowlist
    // and must revoke cleanly once AppContext is released.
    let expoInternalDir = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
      .appendingPathComponent("expo-internal-test-\(suffix)", isDirectory: true)
    addTeardownBlock {
      try? fm.removeItem(at: expoInternalDir)
    }
    try fm.createDirectory(at: expoInternalDir, withIntermediateDirectories: true)
    let allowedAssetURL = expoInternalDir.appendingPathComponent("asset-a.html")
    let peerAssetURL = expoInternalDir.appendingPathComponent("asset-b.html")
    try Data("<a>ok</a>".utf8).write(to: allowedAssetURL)
    try Data("<b>secret</b>".utf8).write(to: peerAssetURL)

    var scopedKeepAlive: AnyObject?
    let scopedWithAsset: WebViewScope
    do {
      let created = WebViewScope.makeForTesting(
        storageScope: storageA,
        allowedLocalAssetPaths: [allowedAssetURL.absoluteString]
      )
      scopedWithAsset = created.scope
      scopedKeepAlive = created.keepAlive
      _ = scopedKeepAlive
    }
    XCTAssertTrue(scopedWithAsset.canAccessFileURL(allowedAssetURL))
    XCTAssertFalse(scopedWithAsset.canAccessFileURL(peerAssetURL))
    XCTAssertFalse(scopedWithAsset.canAccessFileURL(expoInternalDir))
    _ = keepAliveA
    scopedKeepAlive = nil
    XCTAssertFalse(scopedWithAsset.canAccessFileURL(allowedAssetURL))
  }

  @MainActor
  func testWebViewScopeRegistryTracksNestedMounts() {
    let storageA = ExperienceStorageScope(scopeKey: "@test/registry-a")
    let storageB = ExperienceStorageScope(scopeKey: "@test/registry-b")
    let (scopeA, keepAliveA) = WebViewScope.makeForTesting(storageScope: storageA)
    let (scopeB, keepAliveB) = WebViewScope.makeForTesting(storageScope: storageB)
    defer {
      _ = keepAliveA
      _ = keepAliveB
      WebViewScopeRegistry.setLastRegisteredScope(nil)
    }

    WebViewScopeRegistry.setLastRegisteredScope(nil)
    XCTAssertNil(WebViewScopeRegistry.currentScopeForNewViews)

    WebViewScopeRegistry.setLastRegisteredScope(scopeA)
    XCTAssertTrue(WebViewScopeRegistry.currentScopeForNewViews === scopeA)

    let prev1 = WebViewScopeRegistry.pushMountingScope(scopeB)
    XCTAssertNil(prev1)
    XCTAssertTrue(WebViewScopeRegistry.currentScopeForNewViews === scopeB)

    let prev2 = WebViewScopeRegistry.pushMountingScope(scopeA)
    XCTAssertTrue(prev2 === scopeB)
    XCTAssertTrue(WebViewScopeRegistry.currentScopeForNewViews === scopeA)

    WebViewScopeRegistry.popMountingScope(previous: prev2)
    XCTAssertTrue(WebViewScopeRegistry.currentScopeForNewViews === scopeB)

    WebViewScopeRegistry.popMountingScope(previous: prev1)
    XCTAssertTrue(WebViewScopeRegistry.currentScopeForNewViews === scopeA)

    WebViewScopeRegistry.clearLastRegisteredScope(ifMatching: scopeB)
    XCTAssertTrue(WebViewScopeRegistry.currentScopeForNewViews === scopeA)

    WebViewScopeRegistry.clearLastRegisteredScope(ifMatching: scopeA)
    XCTAssertNil(WebViewScopeRegistry.currentScopeForNewViews)

    XCTAssertLessThan(scopeA.registrationOrder, scopeB.registrationOrder)
    let precedence = WebViewScopeTestSupport.exerciseObserverPrecedence(
      newerScope: scopeB,
      olderScope: scopeA
    )
    XCTAssertTrue(precedence.newerAttached)
    XCTAssertFalse(precedence.olderAttached)
    XCTAssertTrue(precedence.activeScopeDuringMount === scopeB)
  }

  @MainActor
  func testWebViewScopeProviderFailsClosedAndConfiguresWKWebViewDataStore() {
    let storageA = ExperienceStorageScope(scopeKey: "@test/provider-\(UUID().uuidString)")
    let (scopeA, keepAliveA) = WebViewScope.makeForTesting(storageScope: storageA)
    defer {
      _ = keepAliveA
      WebViewScopeRegistry.setLastRegisteredScope(nil)
    }

    WebViewScopeRegistry.setLastRegisteredScope(nil)
    let unscopedSnapshot = WebViewScopeTestSupport.providerSnapshotOnCurrentThread()
    XCTAssertEqual(unscopedSnapshot["useNonPersistentDataStore"] as? Bool, true)
    XCTAssertEqual(unscopedSnapshot["disallowSharedCookies"] as? Bool, true)
    XCTAssertEqual(unscopedSnapshot["canAccessURL"] as? Bool, false)
    XCTAssertNil(unscopedSnapshot["websiteDataStoreIdentifier"])

    let unscopedStore = WebViewScopeTestSupport.dataStorePropertiesFromProvider()
    XCTAssertEqual(unscopedStore["isPersistent"] as? Bool, false)

    WebViewScopeRegistry.setLastRegisteredScope(scopeA)
    let scopedStore = WebViewScopeTestSupport.dataStorePropertiesFromProvider()
    XCTAssertEqual(scopedStore["isPersistent"] as? Bool, true)
    if #available(iOS 17.0, *) {
      XCTAssertEqual(scopedStore["identifier"] as? String, storageA.webViewDataStoreIdentifier.uuidString)
    }

    XCTAssertFalse(WebViewScopeTestSupport.isSharedCookiesEffectiveWhenEnabled())

    var offMainSnapshot: [String: Any] = [:]
    let bgExp = expectation(description: "off main provider call")
    DispatchQueue.global().async {
      offMainSnapshot = WebViewScopeTestSupport.providerSnapshot(
        testingFileURL: URL(fileURLWithPath: storageA.documentDirectory)
      )
      bgExp.fulfill()
    }
    wait(for: [bgExp], timeout: 5.0)
    XCTAssertEqual(offMainSnapshot["useNonPersistentDataStore"] as? Bool, true)
    XCTAssertEqual(offMainSnapshot["canAccessURL"] as? Bool, false)
  }

  @MainActor
  func testRNCWebViewImplEnforcesFileURLAndBaseURLPolicies() throws {
    let suffix = UUID().uuidString
    let storageA = ExperienceStorageScope(scopeKey: "@test/impl-a-\(suffix)")
    let storageB = ExperienceStorageScope(scopeKey: "@test/impl-b-\(suffix)")
    let fm = FileManager.default
    let subDir = URL(fileURLWithPath: storageA.documentDirectory, isDirectory: true).appendingPathComponent("sub", isDirectory: true)
    let expoInternalDir = URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
      .appendingPathComponent("impl-internal-\(suffix)", isDirectory: true)

    addTeardownBlock {
      try? fm.removeItem(atPath: storageA.documentDirectory)
      try? fm.removeItem(atPath: storageB.documentDirectory)
      try? fm.removeItem(at: expoInternalDir)
    }
    try fm.createDirectory(at: subDir, withIntermediateDirectories: true)
    try fm.createDirectory(atPath: storageB.documentDirectory, withIntermediateDirectories: true)
    try fm.createDirectory(at: expoInternalDir, withIntermediateDirectories: true)

    let scopedFile = subDir.appendingPathComponent("index.html")
    let peerFile = URL(fileURLWithPath: storageB.documentDirectory, isDirectory: true).appendingPathComponent("secret.html")
    let assetFile = expoInternalDir.appendingPathComponent("bundle.html")
    try Data("<h1>ok</h1>".utf8).write(to: scopedFile)
    try Data("<h1>secret</h1>".utf8).write(to: peerFile)
    try Data("<h1>asset</h1>".utf8).write(to: assetFile)

    let (scopeA, keepAliveA) = WebViewScope.makeForTesting(
      storageScope: storageA,
      allowedLocalAssetPaths: [assetFile.path]
    )
    defer {
      _ = keepAliveA
      WebViewScopeRegistry.setLastRegisteredScope(nil)
    }
    WebViewScopeRegistry.setLastRegisteredScope(scopeA)

    // Blocked allowingReadAccessToURL="file://" falls back to scoped parent directory.
    let resolvedScopedReadAccess = WebViewScopeTestSupport.sanitizedReadAccessURL(
      fileURL: scopedFile,
      allowingReadAccessToURL: "file://"
    )
    XCTAssertEqual(resolvedScopedReadAccess.standardizedFileURL.path, subDir.standardizedFileURL.path)

    // Exact-file allowlisted update asset clamps blocked allowingReadAccessToURL to the file itself.
    let resolvedAssetReadAccess = WebViewScopeTestSupport.sanitizedReadAccessURL(
      fileURL: assetFile,
      allowingReadAccessToURL: "file://"
    )
    XCTAssertEqual(resolvedAssetReadAccess.standardizedFileURL.path, assetFile.standardizedFileURL.path)

    // localhost file URLs normalize to local file URLs; non-localhost file hosts are rejected.
    let localhostURL = URL(string: "file://localhost\(scopedFile.path)")!
    let normalizedLocalhost = WebViewScopeTestSupport.normalizedScopedFileURL(localhostURL)
    XCTAssertEqual(normalizedLocalhost?.path, scopedFile.path)
    XCTAssertTrue(normalizedLocalhost?.host?.isEmpty ?? true)
    XCTAssertNil(WebViewScopeTestSupport.normalizedScopedFileURL(URL(string: "file://evilhost\(scopedFile.path)")!))

    // Directory baseUrl without trailing slash gains trailing slash; exact-file update asset or peer baseUrl is rejected.
    let docDirWithoutSlash = URL(fileURLWithPath: storageA.documentDirectory, isDirectory: false)
    let sanitizedDirBase = WebViewScopeTestSupport.sanitizedHTMLBaseURL(docDirWithoutSlash)
    XCTAssertNotNil(sanitizedDirBase)
    XCTAssertTrue(sanitizedDirBase?.hasDirectoryPath == true)
    XCTAssertNil(WebViewScopeTestSupport.sanitizedHTMLBaseURL(assetFile))
    XCTAssertNil(WebViewScopeTestSupport.sanitizedHTMLBaseURL(peerFile))

    // Direct enforcement on visitSource and decidePolicyForNavigationAction.
    let blockedPeerError = WebViewScopeTestSupport.visitBlockedFileSource(urlString: peerFile.absoluteString)
    XCTAssertEqual(blockedPeerError["code"] as? Int, NSURLErrorNoPermissionsToReadFile)

    let blockedHostError = WebViewScopeTestSupport.visitBlockedFileSource(urlString: "file://evilhost\(scopedFile.path)")
    XCTAssertEqual(blockedHostError["code"] as? Int, NSURLErrorNoPermissionsToReadFile)

    let navResult = WebViewScopeTestSupport.decidePolicyForFileNavigation(url: peerFile)
    XCTAssertEqual(navResult["cancelled"] as? Bool, true)
    let navError = navResult["error"] as? [String: Any]
    XCTAssertEqual(navError?["code"] as? Int, NSURLErrorNoPermissionsToReadFile)
  }
}
