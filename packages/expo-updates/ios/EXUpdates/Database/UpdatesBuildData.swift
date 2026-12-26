// Copyright 2015-present 650 Industries. All rights reserved.

import Foundation

/**
 * The build data stored by the configuration is subject to change when
 * a user updates the binary.
 *
 * This can lead to inconsistent update loading behavior, for
 * example: https://github.com/expo/expo/issues/14372
 *
 * This class wipes the updates and their assets when any of the tracked build
 * data changes. This leaves the user in the same situation as a fresh install.
 *
 * So far we only know that `releaseChannel` and
 * `requestHeaders[expo-channel-name]` are dangerous to change, but have
 * included a few more that both seem unlikely to change (so we clear
 * the updates cache rarely) and likely to
 * cause bugs when they do. The tracked fields are:
 *
 *   EXUpdatesURL
 *   EXUpdatesHasEmbeddedUpdate
 *
 * and all of the values in json
 *
 *   EXUpdatesRequestHeaders
 *
 * and, when code signing is configured,
 *
 *   EXUpdatesCodeSigningCertificate
 *   EXUpdatesCodeSigningMetadata (`alg` and `keyid`)
 *   EXUpdatesCodeSigningIncludeManifestResponseCertificateChain
 *   EXUpdatesConfigCodeSigningAllowUnsignedManifests
 *
 * The signature of an update is verified when the update is downloaded and
 * not again when it is launched, so a stored update is only known to be valid
 * for the code signing configuration of the build that stored it.
 */
internal final class UpdatesBuildData {
  static func ensureBuildDataIsConsistentAsync(database: UpdatesDatabase, directory: URL, config: UpdatesConfig, logger: UpdatesLogger) {
    database.databaseQueue.async {
      let scopeKey = config.scopeKey

      let staticBuildData: [AnyHashable: Any]?
      do {
        staticBuildData = try database.staticBuildData(withScopeKey: scopeKey)
      } catch {
        logger.warn(.buildDataOperationFailed, cause: error, values: ["operation": "getting"])
        return
      }
      let buildData = getBuildDataFromConfig(config)
      if let staticBuildData, isBuildDataConsistent(staticBuildData, buildData, hasOverride: config.hasUpdatesOverride) {
        return
      }

      // Without a record, a signed build cannot trust previously downloaded updates.
      if staticBuildData != nil || config.codeSigningConfiguration != nil {
        clearAllUpdatesAndSetStaticBuildData(database: database, directory: directory, config: config, logger: logger, scopeKey: scopeKey)
        clearManifestMetadataFromDatabase(database: database, logger: logger)
      } else {
        do {
          try database.setStaticBuildData(buildData, withScopeKey: scopeKey)
        } catch {
          logger.warn(.buildDataOperationFailed, cause: error, values: ["operation": "setting"])
          return
        }
      }
    }
  }

  /**
   Fallback data specifically for migration while database data doesn't have these keys

   The code signing keys have no fallback: build data without them means that code signing was off,
   both for a build without code signing and for data stored before these keys were tracked.
   */
  private static let defaultBuildData: [String: Any] = [
    "EXUpdatesHasEmbeddedUpdate": true
  ]

  static func getBuildDataFromConfig(_ config: UpdatesConfig) -> [String: Any] {
    let buildData: [String: Any] = [
      "EXUpdatesURL": config.originalEmbeddedUpdateUrl.absoluteString,
      "EXUpdatesRequestHeaders": config.originalEmbeddedRequestHeaders,
      "EXUpdatesHasEmbeddedUpdate": config.originalHasEmbeddedUpdate
    ]
    return buildData.merging(config.codeSigningConfiguration?.buildData ?? [:]) { current, _ in current }
  }

  static func clearAllUpdatesAndSetStaticBuildData(
    database: UpdatesDatabase,
    directory: URL,
    config: UpdatesConfig,
    logger: UpdatesLogger,
    scopeKey: String
  ) {
    let allUpdates: [Update]
    do {
      allUpdates = try database.allUpdates(withConfig: config)
    } catch {
      logger.warn(.buildDataOperationFailed, cause: error, values: ["operation": "loading updates to reset"])
      return
    }

    do {
      try database.deleteUpdates(allUpdates)
    } catch {
      logger.warn(.buildDataOperationFailed, cause: error, values: ["operation": "clearing updates to reset"])
      return
    }

    // No update is left, so every asset is unused. An asset that stayed would be used for the next
    // update that has an asset with the same key, without checking that the contents are the same.
    let assetsForDeletion: [UpdateAsset]
    do {
      assetsForDeletion = try database.deleteUnusedAssets()
    } catch {
      logger.warn(.buildDataOperationFailed, cause: error, values: ["operation": "clearing assets to reset"])
      return
    }

    // Loaders and launchers look at asset files on this queue, after reading the database, so the
    // files are gone before any of them looks.
    FileDownloader.assetFilesQueue.async {
      UpdatesReaper.deleteFiles(ofAssets: assetsForDeletion, inDirectory: directory, logger: logger) { error, path, _ in
        logger.warn(.buildDataOperationFailed, cause: error, values: ["operation": "deleting asset file \(path) to reset"])
      }
    }

    do {
      try database.setStaticBuildData(getBuildDataFromConfig(config), withScopeKey: scopeKey)
    } catch {
      logger.warn(.buildDataOperationFailed, cause: error, values: ["operation": "setting"])
      return
    }
  }

  private static func clearManifestMetadataFromDatabase(database: UpdatesDatabase, logger: UpdatesLogger) {
    do {
      try database.deleteJsonDataForAllScopeKeys(withKeys: [
        UpdatesDatabase.JSONDataKey.ExtraParmasKey,
        UpdatesDatabase.JSONDataKey.ServerDefinedHeadersKey,
        UpdatesDatabase.JSONDataKey.ManifestFiltersKey
      ])
    } catch {
      logger.warn(.buildDataOperationFailed, cause: error, values: ["operation": "clearing manifest metadata to reset"])
      return
    }
  }

  internal static func isBuildDataConsistent(
    _ lhs: [AnyHashable: Any],
    _ rhs: [AnyHashable: Any],
    hasOverride: Bool = false
  ) -> Bool {
    func comparableData(_ data: [AnyHashable: Any]) -> [AnyHashable: Any] {
      var result = data.merging(defaultBuildData) { current, _ in current }
      // Overrides can change routing and embedded launch behavior, never the signing policy.
      if hasOverride {
        result.removeValue(forKey: UpdatesConfig.EXUpdatesConfigUpdateUrlKey)
        result.removeValue(forKey: UpdatesConfig.EXUpdatesConfigRequestHeadersKey)
        result.removeValue(forKey: UpdatesConfig.EXUpdatesConfigHasEmbeddedUpdateKey)
      }
      return result
    }
    // safest dictionary comparison conversion is still in objective-c
    // swiftlint:disable:next legacy_objc_type
    return NSDictionary(dictionary: comparableData(lhs)).isEqual(to: comparableData(rhs))
  }
}
