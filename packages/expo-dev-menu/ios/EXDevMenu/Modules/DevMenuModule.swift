// Copyright 2015-present 650 Industries. All rights reserved.
import ExpoModulesCore

open class DevMenuModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoDevMenu")

    OnCreate {
      DevMenuManager.shared.setAppContext(self.appContext)
    }

    OnDestroy {
      if DevMenuManager.wasInitilized {
        DevMenuManager.shared.clearAppContext(current: self.appContext)
      }
    }

    // MARK: JavaScript API
    AsyncFunction("openMenu") {
      DevMenuManager.shared.openMenu()
    }

    AsyncFunction("closeMenu") {
      DevMenuManager.shared.closeMenu()
    }

    AsyncFunction("hideMenu") {
      DevMenuManager.shared.hideMenu()
    }

    AsyncFunction("setToolsButtonVisible") { (visible: Bool) in
      DevMenuManager.shared.setShowFloatingActionButton(visible)
    }

    AsyncFunction("addDevMenuCallbacks") { (callbacks: [[String: Any]]) in
      DevMenuManager.shared.registeredCallbacks = callbacks.compactMap { callback in
        guard let name = callback["name"] as? String else {
          return nil
        }

        let shouldCollapse = callback["shouldCollapse"] as? Bool ?? true
        return DevMenuManager.Callback(name: name, shouldCollapse: shouldCollapse)
      }
    }

    AsyncFunction("setAvailableAppKeys") { (keys: [String]) in
      DevMenuManager.shared.availableAppKeys = keys
    }
  }
}
