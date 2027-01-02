import Testing
import Foundation
import React
import ExpoModulesCore
import EXManifests

@testable import EXDevMenu

private final class SpyDevMenuManager: DevMenuManager {
  var toggleMenuCount = 0
  var reloadCount = 0
  var toggleInspectorCount = 0
  var togglePerformanceMonitorCount = 0
  var openJSInspectorCount = 0

  override func toggleMenu() -> Bool {
    toggleMenuCount += 1
    return true
  }

  override func reload() {
    reloadCount += 1
  }

  override func toggleInspector() {
    toggleInspectorCount += 1
  }

  override func togglePerformanceMonitor() {
    togglePerformanceMonitorCount += 1
  }

  override func openJSInspector() {
    openJSInspectorCount += 1
  }
}

@Suite("DevMenu iOS runtime", .serialized)
struct DevMenuRuntimeTests {
  @Test
  func `EXDevMenuAppInfo omits runtimeVersion and hostUrl when manifest and URL are nil`() {
    let manager = DevMenuManager.shared
    let previousManifest = manager.currentManifest
    let previousURL = manager.currentManifestURL
    defer {
      manager.updateCurrentManifest(previousManifest, manifestURL: previousURL)
    }

    manager.updateCurrentManifest(nil, manifestURL: nil)
    let appInfo = manager.getAppInfo()

    #expect(appInfo["runtimeVersion"] == nil)
    #expect(appInfo["hostUrl"] == nil)
  }

  @Test
  func `EXDevMenuAppInfo populates runtimeVersion and sdkVersion from ExpoUpdatesManifest`() {
    let manager = DevMenuManager.shared
    let previousManifest = manager.currentManifest
    let previousURL = manager.currentManifestURL
    defer {
      manager.updateCurrentManifest(previousManifest, manifestURL: previousURL)
    }

    let manifest = ExpoUpdatesManifest(rawManifestJSON: [
      "id": "00000000-0000-0000-0000-000000000001",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "runtimeVersion": "1.2.3",
      "launchAsset": [
        "key": "bundle",
        "contentType": "application/javascript",
        "url": "http://localhost:8081/index.bundle"
      ],
      "extra": [
        "scopeKey": "@test/app",
        "expoClient": [
          "name": "Test App",
          "version": "2.0.0",
          "sdkVersion": "55.0.0"
        ]
      ]
    ])
    let url = URL(string: "http://localhost:8081")!
    manager.updateCurrentManifest(manifest, manifestURL: url)

    let appInfo = manager.getAppInfo()

    #expect(appInfo["runtimeVersion"] as? String == "1.2.3")
    #expect(appInfo["sdkVersion"] as? String == "55.0.0")
    #expect(appInfo["hostUrl"] as? String == "http://localhost:8081")
  }

  @Test
  func `EXDevMenuDevSettings enables development mode when manifest is nil and respects manifest flag`() {
    #expect(EXDevMenuDevSettings.isDevelopmentMode(for: nil) == true)

    let devManifest = ExpoUpdatesManifest(rawManifestJSON: [
      "id": "00000000-0000-0000-0000-000000000002",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "runtimeVersion": "1.0.0",
      "launchAsset": [
        "key": "bundle",
        "contentType": "application/javascript",
        "url": "http://localhost:8081/index.bundle"
      ],
      "extra": [
        "scopeKey": "@test/app",
        "expoGo": [
          "developer": ["tool": "expo-cli"],
          "packagerOpts": ["dev": true]
        ]
      ]
    ])
    #expect(EXDevMenuDevSettings.isDevelopmentMode(for: devManifest) == true)

    let publishedManifest = ExpoUpdatesManifest(rawManifestJSON: [
      "id": "00000000-0000-0000-0000-000000000003",
      "createdAt": "2026-01-01T00:00:00.000Z",
      "runtimeVersion": "1.0.0",
      "launchAsset": [
        "key": "bundle",
        "contentType": "application/javascript",
        "url": "https://u.expo.dev/bundle"
      ],
      "extra": [
        "scopeKey": "@test/app"
      ]
    ])
    #expect(EXDevMenuDevSettings.isDevelopmentMode(for: publishedManifest) == false)
  }

  @Test
  func `DevMenuPackagerConnectionHandler routes dev commands through manager`() {
    let manager = SpyDevMenuManager()
    let handler = DevMenuPackagerConnectionHandler(manager: manager)

    handler.sendDevCommandNotificationHandler(["name": "reload"])
    handler.sendDevCommandNotificationHandler(["name": "toggleDevMenu"])
    handler.sendDevCommandNotificationHandler(["name": "toggleElementInspector"])
    handler.sendDevCommandNotificationHandler(["name": "togglePerformanceMonitor"])
    handler.sendDevCommandNotificationHandler(["name": "openJSInspector"])

    #expect(manager.reloadCount == 1)
    #expect(manager.toggleMenuCount == 1)
    #expect(manager.toggleInspectorCount == 1)
    #expect(manager.togglePerformanceMonitorCount == 1)
    #expect(manager.openJSInspectorCount == 1)
  }

  @Test
  func `clearAppContext clears callbacks and app keys when active context clears`() {
    let manager = DevMenuManager()
    manager.registeredCallbacks = [DevMenuManager.Callback(name: "Item", shouldCollapse: true)]
    manager.availableAppKeys = ["main", "Secondary"]

    manager.clearAppContext(current: nil)

    #expect(manager.registeredCallbacks.isEmpty)
    #expect(manager.availableAppKeys.isEmpty)
  }
  @Test
  func `setAppContext clears stale callbacks when switching contexts and ignores stale clearAppContext`() {
    let manager = DevMenuManager()
    let oldContext = AppContext()
    let newContext = AppContext()

    manager.setAppContext(oldContext)
    manager.registeredCallbacks = [DevMenuManager.Callback(name: "Old", shouldCollapse: true)]
    manager.availableAppKeys = ["main", "OldSecondary"]

    manager.setAppContext(newContext)
    #expect(manager.registeredCallbacks.isEmpty)
    #expect(manager.availableAppKeys.isEmpty)

    manager.registeredCallbacks = [DevMenuManager.Callback(name: "New", shouldCollapse: true)]
    manager.clearAppContext(current: oldContext)

    #expect(manager.currentAppContext === newContext)
    #expect(manager.registeredCallbacks.map(\.name) == ["New"])
  }

  @Test
  func `autoLaunch preserves showsAtLaunch preference across launches`() async {
    let previous = DevMenuPreferences.showsAtLaunch
    defer {
      DevMenuPreferences.showsAtLaunch = previous
    }

    DevMenuPreferences.showsAtLaunch = true
    let manager = DevMenuManager()
    manager.autoLaunch()

    // autoLaunch dispatches onto main queue; wait one turn on main
    await withCheckedContinuation { continuation in
      DispatchQueue.main.async {
        continuation.resume()
      }
    }

    #expect(DevMenuPreferences.showsAtLaunch == true)
  }
}
