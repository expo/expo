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
    _ = keepAliveA

    // Non-file URLs remain allowed.
    for nonFileURLString in ["https://expo.dev", "about:blank", "data:text/html,<h1>Hi</h1>"] {
      let url = URL(string: nonFileURLString)!
      XCTAssertTrue(scopeA.canAccessFileURL(url))
      XCTAssertTrue(scopeA.canAllowReadAccessToURL(url))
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
      XCTAssertTrue(scopeA.canAllowReadAccessToURL(url), "Expected allowed readAccess URL: \(url.path)")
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
      XCTAssertFalse(scopeA.canAllowReadAccessToURL(url), "Expected denied readAccess URL: \(url.path)")
    }

    // Symlink escape inside own document directory pointing to peer project is denied.
    try Data("secret".utf8).write(to: peerSecretURL)
    let symlinkURL = URL(fileURLWithPath: storageA.documentDirectory).appendingPathComponent("peer-link")
    try fm.createSymbolicLink(at: symlinkURL, withDestinationURL: URL(fileURLWithPath: storageB.documentDirectory))
    let symlinkTargetFileURL = symlinkURL.appendingPathComponent("secret.html")
    XCTAssertFalse(scopeA.canAccessFileURL(symlinkURL))
    XCTAssertFalse(scopeA.canAllowReadAccessToURL(symlinkURL))
    XCTAssertFalse(scopeA.canAccessFileURL(symlinkTargetFileURL))
    XCTAssertFalse(scopeA.canAllowReadAccessToURL(symlinkTargetFileURL))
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
  }
}
