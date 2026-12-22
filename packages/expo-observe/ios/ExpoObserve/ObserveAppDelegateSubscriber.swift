// Copyright 2025-present 650 Industries. All rights reserved.

import ExpoModulesCore

public class ObserveAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  // Runs in `ExpoAppDelegate.init()`, before the app delegate starts React Native or expo-updates, so the integrations
  // that the stored config enables see what the libraries log from the start of the launch. It runs after
  // `AppMetricsAppDelegateSubscriber` configures `AppMetrics`, so an early report reads the configured app info.
  public func appDelegateWillBeginInitialization() {
    IntegrationHost.shared.apply(ObserveUserDefaults.integrations ?? [:])
  }

  public func applicationWillResignActive(_ application: UIApplication) {
    AppMetricsActor.isolated {
      await ObservabilityManager.dispatch()
    }
  }

  public func applicationWillTerminate(_ application: UIApplication) {
    AppMetricsActor.isolated {
      await ObservabilityManager.dispatch()
    }
  }
}
