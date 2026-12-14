// Copyright 2015-present 650 Industries. All rights reserved.

import ExpoModulesCore
#if canImport(EXDevLauncherObjC)
import EXDevLauncherObjC
#endif

public class DevLauncherModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoDevLauncher")

    AsyncFunction("loadApp") { (url: URL, promise: Promise) in
      if url.scheme == nil {
        throw DevLauncherInvalidURLException()
      }

      EXDevLauncherController.sharedInstance().loadApp(
        url,
        withProjectUrl: nil,
        onSuccess: {
          promise.resolve(true)
        },
        onError: { error in
          promise.reject(DevLauncherLoadAppException(error.localizedDescription).causedBy(error))
        }
      )
    }
  }
}
