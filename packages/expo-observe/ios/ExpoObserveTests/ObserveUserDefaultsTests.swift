import Testing

@testable import ExpoObserve

@AppMetricsActor
@Suite("ObserveUserDefaults", .serialized)
struct ObserveUserDefaultsTests {
  init() {
    // Remove the persistent domain to simulate a fresh install between tests.
    UserDefaults.standard.removePersistentDomain(forName: "dev.expo.observe")
  }

  @Test
  func `integration values are kept per integration and removed by nil`() {
    #expect(ObserveUserDefaults.integrationValue(integration: "a", key: "cursor") == nil)
    ObserveUserDefaults.setIntegrationValue("1", integration: "a", key: "cursor")
    ObserveUserDefaults.setIntegrationValue("2", integration: "b", key: "cursor")
    #expect(ObserveUserDefaults.integrationValue(integration: "a", key: "cursor") == "1")
    #expect(ObserveUserDefaults.integrationValue(integration: "b", key: "cursor") == "2")
    ObserveUserDefaults.setIntegrationValue(nil, integration: "a", key: "cursor")
    #expect(ObserveUserDefaults.integrationValue(integration: "a", key: "cursor") == nil)
  }

  @Test
  func `config defaults to nil`() {
    #expect(ObserveUserDefaults.config == nil)
  }

  @Test
  func `setConfig with dispatchingEnabled false persists false`() {
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchingEnabled: false))
    #expect(ObserveUserDefaults.config?.dispatchingEnabled == false)
  }

  @Test
  func `setConfig overwrites previous value`() {
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchingEnabled: false))
    #expect(ObserveUserDefaults.config?.dispatchingEnabled == false)
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchingEnabled: true))
    #expect(ObserveUserDefaults.config?.dispatchingEnabled == true)
  }

  @Test
  func `setConfig with nil field clears previously set value`() {
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchingEnabled: false))
    #expect(ObserveUserDefaults.config?.dispatchingEnabled == false)
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchingEnabled: nil))
    #expect(ObserveUserDefaults.config != nil)
    #expect(ObserveUserDefaults.config?.dispatchingEnabled == nil)
  }

  @Test
  func `sampleRate defaults to nil`() {
    #expect(ObserveUserDefaults.config?.sampleRate == nil)
  }

  @Test
  func `setConfig with sampleRate persists Double value`() {
    ObserveUserDefaults.setConfig(PersistedConfig(sampleRate: 0.25))
    #expect(ObserveUserDefaults.config?.sampleRate == 0.25)
  }

  @Test
  func `setConfig sampleRate 0_0 is distinct from nil`() {
    ObserveUserDefaults.setConfig(PersistedConfig(sampleRate: 0.0))
    #expect(ObserveUserDefaults.config?.sampleRate == 0.0)
  }

  @Test
  func `setConfig sampleRate nil clears previously set value`() {
    ObserveUserDefaults.setConfig(PersistedConfig(sampleRate: 0.5))
    #expect(ObserveUserDefaults.config?.sampleRate == 0.5)
    ObserveUserDefaults.setConfig(PersistedConfig(sampleRate: nil))
    #expect(ObserveUserDefaults.config?.sampleRate == nil)
  }

  @Test
  func `ignored names persist and omitted lists reset them`() {
    ObserveUserDefaults.setConfig(
      PersistedConfig(ignoredMetrics: ["expo.app_startup.tti"], ignoredEvents: ["custom.event"])
    )
    #expect(ObserveUserDefaults.config?.ignoredMetrics == ["expo.app_startup.tti"])
    #expect(ObserveUserDefaults.config?.ignoredEvents == ["custom.event"])
    ObserveUserDefaults.setConfig(PersistedConfig())
    #expect(ObserveUserDefaults.config?.ignoredMetrics == nil)
    #expect(ObserveUserDefaults.config?.ignoredEvents == nil)
  }

  @Test
  func `old persisted JSON decodes with nil ignored lists`() throws {
    let oldData = Data(#"{"dispatchingEnabled":true,"sampleRate":0.5}"#.utf8)
    let config = try JSONDecoder().decode(PersistedConfig.self, from: oldData)
    #expect(config.ignoredMetrics == nil)
    #expect(config.ignoredEvents == nil)
  }

  @Test
  func `dispatchInDebug defaults to nil`() {
    #expect(ObserveUserDefaults.config?.dispatchInDebug == nil)
  }

  @Test
  func `setConfig with dispatchInDebug true persists true`() {
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchInDebug: true))
    #expect(ObserveUserDefaults.config?.dispatchInDebug == true)
  }

  @Test
  func `setConfig with dispatchInDebug false persists false`() {
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchInDebug: false))
    #expect(ObserveUserDefaults.config?.dispatchInDebug == false)
  }

  @Test
  func `setConfig dispatchInDebug nil clears previously set value`() {
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchInDebug: true))
    #expect(ObserveUserDefaults.config?.dispatchInDebug == true)
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchInDebug: nil))
    #expect(ObserveUserDefaults.config?.dispatchInDebug == nil)
  }

  // MARK: - PersistedBundleDefaults

  @Test
  func `bundleDefaults defaults to nil on fresh install`() {
    #expect(ObserveUserDefaults.bundleDefaults == nil)
  }

  @Test
  func `setBundleDefaults persists environment and isJsDev together`() {
    ObserveUserDefaults.setBundleDefaults(
      PersistedBundleDefaults(environment: "development", isJsDev: true)
    )
    #expect(ObserveUserDefaults.bundleDefaults?.environment == "development")
    #expect(ObserveUserDefaults.bundleDefaults?.isJsDev == true)
  }

  @Test
  func `setBundleDefaults overwrites previous record fully`() {
    ObserveUserDefaults.setBundleDefaults(
      PersistedBundleDefaults(environment: "development", isJsDev: true)
    )
    ObserveUserDefaults.setBundleDefaults(
      PersistedBundleDefaults(environment: "production", isJsDev: false)
    )
    #expect(ObserveUserDefaults.bundleDefaults?.environment == "production")
    #expect(ObserveUserDefaults.bundleDefaults?.isJsDev == false)
  }

  @Test
  func `setBundleDefaults does not affect PersistedConfig`() {
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchingEnabled: false, sampleRate: 0.5))
    ObserveUserDefaults.setBundleDefaults(
      PersistedBundleDefaults(environment: "production", isJsDev: false)
    )
    #expect(ObserveUserDefaults.config?.dispatchingEnabled == false)
    #expect(ObserveUserDefaults.config?.sampleRate == 0.5)
  }

  @Test
  func `setConfig does not affect bundleDefaults`() {
    ObserveUserDefaults.setBundleDefaults(
      PersistedBundleDefaults(environment: "development", isJsDev: true)
    )
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchingEnabled: true))
    #expect(ObserveUserDefaults.bundleDefaults?.environment == "development")
    #expect(ObserveUserDefaults.bundleDefaults?.isJsDev == true)
  }

  // MARK: - Launch without consent

  @Test
  func `deleteStoredSettings removes every Observe setting`() {
    ObserveUserDefaults.setConfig(PersistedConfig(dispatchingEnabled: false))
    ObserveUserDefaults.setBundleDefaults(PersistedBundleDefaults(environment: "production", isJsDev: false))
    ObserveUserDefaults.lastDispatchedMetricId = 5
    ObserveUserDefaults.lastDispatchedLogId = 7
    ObserveUserDefaults.lastDispatchDate = Date()

    ObserveUserDefaults.deleteStoredSettings()

    #expect(UserDefaults.standard.persistentDomain(forName: "dev.expo.observe")?.isEmpty ?? true)
    #expect(ObserveUserDefaults.config == nil)
    #expect(ObserveUserDefaults.bundleDefaults == nil)
    #expect(ObserveUserDefaults.lastDispatchedMetricId == -1)
    #expect(ObserveUserDefaults.lastDispatchedLogId == -1)
    #expect(ObserveUserDefaults.lastDispatchDate == nil)
  }

  // MARK: - Revoke

  @Test
  func `a revoke deletes every Observe setting`() {
    ObserveUserDefaults.lastDispatchedMetricId = 5
    ObserveUserDefaults.lastDispatchedLogId = 7
    ObserveUserDefaults.lastDispatchDate = Date()

    applyConsent(.notGranted) { _ in }

    #expect(ObserveUserDefaults.lastDispatchedMetricId == -1)
    #expect(ObserveUserDefaults.lastDispatchedLogId == -1)
    #expect(ObserveUserDefaults.lastDispatchDate == nil)
  }

  @Test
  func `a grant keeps the Observe settings`() {
    ObserveUserDefaults.lastDispatchedMetricId = 5

    applyConsent(.granted) { _ in }

    #expect(ObserveUserDefaults.lastDispatchedMetricId == 5)
  }

  @Test
  func `cleanUpLegacyKeys removes only the legacy keys`() throws {
    let suiteName = "dev.expo.observe.tests.legacy-keys"
    let defaults = try #require(UserDefaults(suiteName: suiteName))
    defer {
      defaults.removePersistentDomain(forName: suiteName)
    }
    defaults.set(true, forKey: "dispatchingEnabled")
    defaults.set(3, forKey: "lastDispatchedEntryId")
    defaults.set(4, forKey: "lastDispatchedLogEntryId")
    defaults.set(Int64(5), forKey: "lastDispatchedMetricId")
    ObserveUserDefaults.cleanUpLegacyKeys(from: defaults)
    #expect(defaults.object(forKey: "dispatchingEnabled") == nil)
    #expect(defaults.object(forKey: "lastDispatchedEntryId") == nil)
    #expect(defaults.object(forKey: "lastDispatchedLogEntryId") == nil)
    #expect(defaults.object(forKey: "lastDispatchedMetricId") as? Int64 == 5)
  }
}
