// Copyright 2025-present 650 Industries. All rights reserved.

import EASClient
import ExpoModulesCore

internal struct Config: Record {
  @Field var environment: String?
  @Field var dispatchingEnabled: Bool?
  @Field var dispatchInDebug: Bool?
  @Field var sampleRate: Double?
  @Field var errorSampleRate: Double?
  @Field var ignoredMetrics: [String] = []
  @Field var ignoredEvents: [String] = []
  @Field var integrations: [String: Any]?
}

internal enum ConsentValue: String, Enumerable {
  case granted
  case notGranted = "not-granted"
}

internal struct BundleDefaults: Record {
  @Field var environment: String = ""
  @Field var isJsDev: Bool = false
}

public final class ObserveModule: Module {
  private var lastIntegrations: [String: Any] = [:]

  public func definition() -> ModuleDefinition {
    Name("ExpoObserve")

    Events("configure")

    OnCreate {
      // Deletes what a build with consent stored. Module start is late enough, because nothing is
      // sent without consent.
      if ObserveConsent.state == .notGranted {
        ObserveUserDefaults.deleteStoredSettings()
      }
      // The observability manager needs to know the project id. Currently it's available only through `expo-constants`,
      // which is not great as it requires the app context. Ideally if we move EAS-specific config to `expo-eas-client` at some point.
      if let manifest = getManifest(appContext), let projectId = getProjectId(manifest: manifest) {
        let baseUrl = getBaseUrl(manifest)
        ObservabilityManager.setEndpointUrl(baseUrl, projectId: projectId, useGzip: getUseGzip(manifest))
      }
    }

    Constant("clientId") {
      EASClientID.uuid().uuidString.lowercased()
    }

    AsyncFunction("setConsent") { [weak appContext = self.appContext] (consent: ConsentValue) in
      await applyConsent(consent, toAppMetrics: AppMetrics.setConsent(granted:))
      IntegrationHost.shared.consentDidChange()
      appContext?.moduleRegistry.getModule(implementing: ObserveIntegrationsModule.self)?.consentDidChange()
    }

    AsyncFunction("dispatchEvents") {
      await ObservabilityManager.dispatch()
    }

    Function("configure") { (config: Config) in
      AppMetricsActor.isolated {
        // Each call to `configure(...)` is a full replacement: absent fields reset prior values.
        ObserveUserDefaults.setConfig(
          PersistedConfig(
            dispatchingEnabled: config.dispatchingEnabled,
            dispatchInDebug: config.dispatchInDebug,
            sampleRate: config.sampleRate,
            errorSampleRate: config.errorSampleRate,
            ignoredMetrics: config.ignoredMetrics,
            ignoredEvents: config.ignoredEvents
          )
        )
        let resolvedEnvironment = config.environment ?? ObserveUserDefaults.bundleDefaults?.environment
        if let resolvedEnvironment {
          AppMetrics.setEnvironment(resolvedEnvironment)
        }
      }

      let integrationConfigs = IntegrationHost.configs(from: config.integrations)
      ObserveUserDefaults.integrations = integrationConfigs
      IntegrationHost.shared.apply(integrationConfigs)
      self.appContext?.moduleRegistry.getModule(implementing: ObserveIntegrationsModule.self)?.apply(integrationConfigs)

      // Broadcast the integrations config so integration libraries (e.g. expo-image) can activate.
      self.lastIntegrations = config.integrations ?? [:]
      self.emit(event: "configure", payload: ["integrations": self.lastIntegrations])
    }

    Function("getIntegrations") {
      return self.lastIntegrations
    }

    Function("markIntegrationRegistered") { (name: String) in
      self.appContext?.moduleRegistry.getModule(implementing: ObserveIntegrationsModule.self)?.markRegistered(name)
    }

    Function("hasUserContentPrivacyEntry") {
      let url = Bundle.main.url(forResource: "PrivacyInfo", withExtension: "xcprivacy")
      return hasUserContentEntry(privacyManifest: url.flatMap { try? Data(contentsOf: $0) })
    }

    Function("setBundleDefaults") { (defaults: BundleDefaults) in
      guard !defaults.environment.isEmpty else {
        logger.warn(
          "[EAS Observe] setBundleDefaults received empty environment; skipping. "
            + "This is a bug in the JS layer — `process.env.NODE_ENV` should always resolve."
        )
        return
      }
      AppMetricsActor.isolated {
        ObserveUserDefaults.setBundleDefaults(
          PersistedBundleDefaults(environment: defaults.environment, isJsDev: defaults.isJsDev)
        )
        AppMetrics.setEnvironment(defaults.environment)
      }
    }
  }
}

private func getManifest(_ appContext: AppContext?) -> [String: Any]? {
  guard let manifest = appContext?.constants?.constant(forKey: "manifest") as? [String: Any] else {
    logger.warn("[EAS Observe] Unable to read the manifest")
    return nil
  }
  return manifest
}

private func getProjectId(manifest: [String: Any]) -> String? {
  let value = getManifestProperty("extra.eas.projectId", manifest)
  guard let projectId = value as? String else {
    logger.warn("[EAS Observe] Unable to get the project ID")
    return nil
  }
  return projectId
}

private func getBaseUrl(_ manifest: [String: Any]) -> String? {
  return getManifestProperty("extra.eas.observe.endpointUrl", manifest) as? String
}

/// Whether uploads are gzip-compressed. Without a supported extra.eas.observe.compression value,
/// only uploads to the Expo Observe endpoint are compressed, because a custom endpoint may not
/// read gzip.
internal func getUseGzip(_ manifest: [String: Any]) -> Bool {
  let value = getManifestProperty("extra.eas.observe.compression", manifest)
  switch value as? String {
  case "gzip":
    return true
  case "none":
    return false
  default:
    let useGzip = getBaseUrl(manifest) == nil
    if let value, !(value is NSNull) {
      logger.warn(
        "[Expo Observe] The app config sets extra.eas.observe.compression to \"\(value)\", which is not "
          + "supported, so uploads are \(useGzip ? "gzip-compressed" : "not compressed"). "
          + "Set it to \"gzip\" or \"none\"."
      )
    }
    return useGzip
  }
}

/// Traverses the manifest using a dot-separated property chain.
/// For example, "extra.eas.projectId" will navigate manifest["extra"]["eas"]["projectId"].
private func getManifestProperty(_ propertyChain: String, _ manifest: [String: Any]) -> Any? {
  let keys = propertyChain.split(separator: ".").map { String($0) }
  var value: Any? = manifest
  for key in keys {
    guard let nestedValue = value as? [String: Any], let nextValue = nestedValue[key] else {
      return nil
    }
    value = nextValue
  }
  return value
}

/// Whether the privacy manifest declares a user content data type, which covers user feedback.
internal func hasUserContentEntry(privacyManifest: Data?) -> Bool {
  guard let privacyManifest,
    let plist = try? PropertyListSerialization.propertyList(from: privacyManifest, format: nil) as? [String: Any],
    let dataTypes = plist["NSPrivacyCollectedDataTypes"] as? [[String: Any]]
  else {
    return false
  }
  let userContentTypes: Set = [
    "NSPrivacyCollectedDataTypeOtherUserContent",
    "NSPrivacyCollectedDataTypeCustomerSupport",
  ]
  return dataTypes.contains { userContentTypes.contains($0["NSPrivacyCollectedDataType"] as? String ?? "") }
}

/// Applies a consent change to App Metrics. A revoke also deletes the Observe settings, the dispatch
/// cursors among them.
@AppMetricsActor
func applyConsent(
  _ consent: ConsentValue,
  toAppMetrics setAppMetricsConsent: @AppMetricsActor (Bool) -> Void
) {
  setAppMetricsConsent(consent == .granted)
  if consent == .notGranted {
    ObserveUserDefaults.deleteStoredSettings()
  }
}
