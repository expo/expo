// Copyright 2026-present 650 Industries. All rights reserved.

import ExpoModulesCore
import ExpoObserveInterface

/// Registers the Expo Observe integration of expo-updates. `subscriberDidRegister` runs before the app code, so the
/// integration starts before expo-updates logs its first entry. Without expo-observe, the integration never starts.
public final class ExpoUpdatesAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func subscriberDidRegister() {
    ObserveIntegrationRegistry.shared.register(ExpoUpdatesObserveIntegration())
  }
}
