// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation
import React
import ExpoModulesCore

class DevMenuPackagerConnectionHandler {
  weak var manager: DevMenuManager?
#if DEBUG
  private weak var registeredPackagerConnection: RCTPackagerConnection?
  private var handlerTokens: [RCTHandlerToken] = []
#endif

  init(manager: DevMenuManager) {
    self.manager = manager
  }

#if DEBUG
  deinit {
    removeHandlers()
  }
#endif

  func setup() {
    // `RCT_DEV` isn't available in Swift, that's why we used `DEBUG` instead.
    // It shouldn't diverge, because of the definition of `RCT_DEV`.
#if DEBUG
    DispatchQueue.main.async { [weak self] in
      guard let self, let manager = self.manager else { return }
      self.disableRnDevMenu(manager)

      let devSettings: RCTDevSettings? = manager.currentAppContext?.nativeModule(named: "DevSettings")
// TODO(gabrieldonadel): Remove this once we bump react-native-macos to 0.84
#if !os(macOS)
      let packagerConnection = devSettings?.packagerConnection
#else
      let packagerConnection: RCTPackagerConnection? = RCTPackagerConnection.shared()
#endif
      guard let packagerConnection else {
        self.removeHandlers()
        return
      }
      self.registerHandlers(on: packagerConnection)
    }
#endif
  }

#if DEBUG
  func registerHandlers(on packagerConnection: RCTPackagerConnection) {
    removeHandlers()
    registeredPackagerConnection = packagerConnection
    handlerTokens = [
      packagerConnection.addNotificationHandler(
        { [weak self] params in
          self?.sendDevCommandNotificationHandler(params)
        },
        queue: DispatchQueue.main,
        forMethod: "sendDevCommand"
      ),
      packagerConnection.addNotificationHandler(
        { [weak self] params in
          self?.devMenuNotificationHandler(params)
        },
        queue: DispatchQueue.main,
        forMethod: "devMenu"
      )
    ]
  }

  func removeHandlers() {
    if let packagerConnection = registeredPackagerConnection {
      for token in handlerTokens {
        packagerConnection.removeHandler(token)
      }
    }
    handlerTokens.removeAll()
    registeredPackagerConnection = nil
  }
#endif

  private func disableRnDevMenu(_ manager: DevMenuManager) {
// TODO(gabrieldonadel): Remove this once we bump react-native-macos to 0.84
#if !os(macOS)
    let rctDevMenu: RCTDevMenu? = manager.currentAppContext?.nativeModule(named: "RCTDevMenu")
    rctDevMenu?.devMenuEnabled = false
    rctDevMenu?.keyboardShortcutsEnabled = false
#endif
    DevMenuKeyCommandsInterceptor.reinstall()
  }

  @objc
  func sendDevCommandNotificationHandler(_ params: [String: Any]) {
    guard let manager = manager,
      let command = params["name"] as? String
    else {
      return
    }

    switch command {
    case "reload":
      manager.reload()
    case "toggleDevMenu":
      manager.toggleMenu()
    case "toggleElementInspector":
      manager.toggleInspector()
    case "togglePerformanceMonitor":
      manager.togglePerformanceMonitor()
    case "openJSInspector":
      manager.openJSInspector()
    default:
      print("[DevMenu] Unknown command from packager: \(command)")
    }
  }

  @objc
  func devMenuNotificationHandler(_ params: [String: Any]) {
    self.manager?.toggleMenu()
  }
}
