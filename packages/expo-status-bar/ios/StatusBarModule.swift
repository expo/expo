// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesCore
import UIKit

public final class StatusBarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoStatusBar")

    Function("setVerticalBarBehavior") { (behavior: VerticalBarBehavior) in
      #if canImport(UIKit, _version: 9127.0.85)
      if #available(iOS 27.1, tvOS 27.1, *) {
        DispatchQueue.main.async {
          VerticalBarBehaviorOverride.set(behavior)
        }
      }
      #endif
    }
  }
}
