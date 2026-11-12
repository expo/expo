// Copyright 2025-present 650 Industries. All rights reserved.

import Foundation

/// Snapshot of the last `configure(...)` payload.
internal struct PersistedConfig: Codable {
  var dispatchingEnabled: Bool?
  var dispatchInDebug: Bool?
  var sampleRate: Double?
  var errorSampleRate: Double?
  var ignoredMetrics: [String]?
  var ignoredEvents: [String]?
}

/// Bundle-derived facts pushed from the JS layer at package import time.
///
/// Set atomically by `setBundleDefaults`.
internal struct PersistedBundleDefaults: Codable {
  var environment: String
  var isJsDev: Bool
}

/// Class that manages a custom `UserDefaults` database with `"dev.expo.observe"` suite name.
@AppMetricsActor
internal final class ObserveUserDefaults: UserDefaults {
  private nonisolated static let suiteName = "dev.expo.observe"

  /// Singleton instance of the user defaults for EAS Observe.
  private static let defaults = ConsentGatedDefaults(ObserveUserDefaults())

  /// Enum with keys used within this user defaults database.
  private enum Keys: String {
    case lastDispatchedMetricId
    case lastDispatchedLogId
    case lastDispatchDate
    case config
    case bundleDefaults
  }

  private init() {
    // It's safe to force-unwrap as `init?(suiteName:)` fails only if `suiteName`
    // is the same as the app's main bundle identifier or the global domain.
    super.init(suiteName: Self.suiteName)!
    Self.cleanUpLegacyKeys(from: self)
  }

  /// Date when events with metrics were last sent and received by the backend.
  static var lastDispatchDate: Date? {
    get {
      if let dateString = defaults.object(forKey: Keys.lastDispatchDate.rawValue) as? String {
        let formatter = ISO8601DateFormatter()
        return formatter.date(from: dateString)
      }
      return nil
    }
    set {
      defaults.set(newValue?.ISO8601Format(), forKey: Keys.lastDispatchDate.rawValue)
    }
  }

  /// Id of the last metric row dispatched. Each successful dispatch advances this past the largest id
  /// in the batch so the next dispatch reads only newer rows. Auto-increment ids are monotonic in
  /// SQLite, so a date-independent cursor avoids drift when the device clock changes.
  static var lastDispatchedMetricId: Int64 {
    get {
      return (defaults.object(forKey: Keys.lastDispatchedMetricId.rawValue) as? Int64) ?? -1
    }
    set {
      defaults.set(newValue, forKey: Keys.lastDispatchedMetricId.rawValue)
    }
  }

  /// Id of the last log row dispatched. Tracked separately from the metric cursor so a logs request
  /// failure does not block metrics dispatch (and vice versa) — both signals move forward independently.
  static var lastDispatchedLogId: Int64 {
    get {
      return (defaults.object(forKey: Keys.lastDispatchedLogId.rawValue) as? Int64) ?? -1
    }
    set {
      defaults.set(newValue, forKey: Keys.lastDispatchedLogId.rawValue)
    }
  }

  static var config: PersistedConfig? {
    guard let data = defaults.object(forKey: Keys.config.rawValue) as? Data else { return nil }
    return try? JSONDecoder().decode(PersistedConfig.self, from: data)
  }

  static func setConfig(_ newValue: PersistedConfig) {
    guard let data = try? JSONEncoder().encode(newValue) else { return }
    defaults.set(data, forKey: Keys.config.rawValue)
  }

  static var bundleDefaults: PersistedBundleDefaults? {
    guard let data = defaults.object(forKey: Keys.bundleDefaults.rawValue) as? Data else { return nil }
    return try? JSONDecoder().decode(PersistedBundleDefaults.self, from: data)
  }

  static func setBundleDefaults(_ newValue: PersistedBundleDefaults) {
    guard let data = try? JSONEncoder().encode(newValue) else { return }
    defaults.set(data, forKey: Keys.bundleDefaults.rawValue)
  }

  /// Deletes every saved value. Runs at a launch without consent and at a revoke.
  nonisolated static func deleteStoredSettings() {
    UserDefaults.standard.removePersistentDomain(forName: suiteName)
  }

  /// A string that a library integration stores, under a key that starts with the integration's
  /// name. Setting `nil` removes it.
  static func integrationValue(integration: String, key: String) -> String? {
    return defaults.object(forKey: integrationKey(integration: integration, key: key)) as? String
  }

  static func setIntegrationValue(_ value: String?, integration: String, key: String) {
    defaults.set(value, forKey: integrationKey(integration: integration, key: key))
  }

  private static func integrationKey(integration: String, key: String) -> String {
    return "integration.\(integration).\(key)"
  }

  // MARK: - Legacy keys

  /// Keys that older versions wrote and nothing reads anymore.
  private enum LegacyKeys: String, CaseIterable {
    /// Replaced by `config`.
    case dispatchingEnabled
    /// Replaced by `lastDispatchedMetricId` when the JSON storage was replaced with SQLite.
    case lastDispatchedEntryId
    /// Replaced by `lastDispatchedLogId` when the JSON storage was replaced with SQLite.
    case lastDispatchedLogEntryId
  }

  /// Removes the values stored under `LegacyKeys` so they don't stay on the device forever.
  nonisolated static func cleanUpLegacyKeys(from defaults: UserDefaults) {
    for key in LegacyKeys.allCases where defaults.object(forKey: key.rawValue) != nil {
      defaults.removeObject(forKey: key.rawValue)
    }
  }
}
