// Copyright 2015-present 650 Industries. All rights reserved.

import ExpoModulesCore

public final class ExpoDevBannerModule: Module {
  #if DEBUG
  private let banner = DevBanner()
  #endif

  public func definition() -> ModuleDefinition {
    Name("ExpoDevBanner")

    AsyncFunction("show") { (message: String, color: UIColor, backgroundColor: UIColor) in
      #if DEBUG
      let banner = self.banner
      MainActor.assumeIsolated {
        banner.show(message: message, color: color, backgroundColor: backgroundColor)
      }
      #endif
    }.runOnQueue(.main)

    AsyncFunction("hide") {
      #if DEBUG
      let banner = self.banner
      MainActor.assumeIsolated {
        banner.hide()
      }
      #endif
    }.runOnQueue(.main)

    OnDestroy {
      #if DEBUG
      let banner = self.banner
      Task { @MainActor in
        banner.dismissImmediately()
      }
      #endif
    }
  }
}
