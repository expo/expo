// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import React
import ExpoModulesCore
import EXManifests

class EXDevMenuDevSettings: NSObject {
  static func isDevelopmentMode(for manifest: Manifest?) -> Bool {
    return manifest?.isDevelopmentMode() ?? true
  }

  static func getDevSettings() -> [String: Bool] {
    var devSettings: [String: Bool] = [:]

    devSettings["isElementInspectorShown"] = false
    devSettings["isHotLoadingEnabled"] = false
    devSettings["isPerfMonitorShown"] = false

    devSettings["isElementInspectorAvailable"] = false
    devSettings["isHotLoadingAvailable"] = false
    devSettings["isPerfMonitorAvailable"] = false
    devSettings["isJSInspectorAvailable"] = false

    let manager = DevMenuManager.shared

    if let bridgeSettings: RCTDevSettings = manager.currentAppContext?.nativeModule(named: "DevSettings") {
      #if !os(macOS)
        let perfMonitorModule: NSObject? = manager.currentAppContext?.nativeModule(named: "PerfMonitor")
        let isPerfMonitorAvailable: Bool = perfMonitorModule != nil
      #else
        let isPerfMonitorAvailable = false
      #endif

      let isDevelopmentMode = Self.isDevelopmentMode(for: manager.currentManifest)

      devSettings["isElementInspectorShown"] = bridgeSettings.isElementInspectorShown
      devSettings["isHotLoadingEnabled"] = bridgeSettings.isHotLoadingEnabled
      devSettings["isPerfMonitorShown"] = bridgeSettings.isPerfMonitorShown
      devSettings["isHotLoadingAvailable"] = bridgeSettings.isHotLoadingAvailable
      devSettings["isPerfMonitorAvailable"] = isPerfMonitorAvailable && isDevelopmentMode
      devSettings["isJSInspectorAvailable"] = bridgeSettings.isDeviceDebuggingAvailable
      devSettings["isElementInspectorAvailable"] = isDevelopmentMode
    }

    return devSettings
  }
}
