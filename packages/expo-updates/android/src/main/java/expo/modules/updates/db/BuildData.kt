package expo.modules.updates.db

import expo.modules.manifests.core.toMap
import expo.modules.updates.UpdatesConfiguration
import expo.modules.updates.codesigning.CODE_SIGNING_METADATA_ALGORITHM_KEY
import expo.modules.updates.codesigning.CODE_SIGNING_METADATA_DEFAULT_KEY_ID
import expo.modules.updates.codesigning.CODE_SIGNING_METADATA_KEY_ID_KEY
import expo.modules.updates.codesigning.CodeSigningAlgorithm
import expo.modules.updates.db.dao.JSONDataDao
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.manifest.ManifestMetadata
import org.json.JSONObject
import java.io.File

/**
 * The build data stored by the configuration is subject to change when
 * a user updates the binary.
 *
 * This can lead to inconsistent update loading behavior, for
 * example: https://github.com/expo/expo/issues/14372
 *
 * This singleton wipes the updates and their assets when any of the tracked build data
 * changes. This leaves the user in the same situation as a fresh install.
 *
 * So far we only know that `requestHeaders[expo-channel-name]` os dangerous to change, but have
 * included a few more that both seem unlikely to change (so we clear
 * the updates cache rarely) and likely to
 * cause bugs when they do. The tracked fields are:
 *
 *   UPDATES_CONFIGURATION_UPDATE_URL_KEY
 *   UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY
 *
 * and all of the values in json
 *
 *   UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY
 *
 * and, when there is a code signing certificate, the code signing configuration
 *
 *   UPDATES_CONFIGURATION_CODE_SIGNING_CERTIFICATE
 *   UPDATES_CONFIGURATION_CODE_SIGNING_METADATA (`keyid` and `alg`)
 *   UPDATES_CONFIGURATION_CODE_SIGNING_INCLUDE_MANIFEST_RESPONSE_CERTIFICATE_CHAIN
 *   UPDATES_CONFIGURATION_CODE_SIGNING_ALLOW_UNSIGNED_MANIFESTS
 *
 * The code signing configuration is tracked because the signature of an update is only verified
 * when the update is downloaded. An update that was stored under a different code signing
 * configuration was never verified against the current one, so it must not be launched.
 */
object BuildData {
  fun ensureBuildDataIsConsistent(
    updatesConfiguration: UpdatesConfiguration,
    database: UpdatesDatabase,
    updatesDirectory: File,
    logger: UpdatesLogger
  ) {
    val scopeKey = updatesConfiguration.scopeKey
    val buildJSON = getBuildDataFromDatabase(database, scopeKey)
    // Without a record, a signed build cannot trust any previously downloaded updates.
    if (buildJSON != null && isBuildDataConsistent(updatesConfiguration, buildJSON)) {
      return
    }
    if (buildJSON != null || updatesConfiguration.codeSigningCertificate != null) {
      clearAllUpdatesFromDatabase(database)
      // No update is left to use the stored assets. They have to go too, because an update that is
      // loaded later reuses the stored file of an asset with the same key without checking its hash.
      Reaper.deleteUnusedAssets(database, updatesDirectory, logger)
      clearManifestMetadataFromDatabase(database)
    }
    setBuildDataInDatabase(database, updatesConfiguration)
  }

  fun clearAllUpdatesFromDatabase(database: UpdatesDatabase) {
    val allUpdates = database.updateDao().loadAllUpdates()
    database.updateDao().deleteUpdates(allUpdates)
  }

  fun clearManifestMetadataFromDatabase(database: UpdatesDatabase) {
    ManifestMetadata.clearMetadataForBuildDataClearOperation(database)
  }

  fun isBuildDataConsistent(
    updatesConfiguration: UpdatesConfiguration,
    databaseBuildData: JSONObject
  ): Boolean {
    val configBuildData = defaultBuildData + getBuildDataFromConfig(updatesConfiguration).toMap()
    val dbBuildData = defaultBuildData + databaseBuildData.toMap()
    // Overrides can change routing and embedded launch behavior, never the signing policy.
    if (updatesConfiguration.hasUpdatesOverride) {
      return configBuildData - overridableKeys == dbBuildData - overridableKeys
    }
    return configBuildData == dbBuildData
  }

  private val overridableKeys = setOf(
    UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY,
    UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY,
    UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY
  )

  fun setBuildDataInDatabase(
    database: UpdatesDatabase,
    updatesConfiguration: UpdatesConfiguration
  ) {
    val buildDataJSON = getBuildDataFromConfig(updatesConfiguration)
    database.jsonDataDao()?.setJSONStringForKey(
      JSONDataDao.JSONDataKey.STATIC_BUILD_DATA,
      buildDataJSON.toString(),
      updatesConfiguration.scopeKey
    )
  }

  fun getBuildDataFromDatabase(database: UpdatesDatabase, scopeKey: String): JSONObject? {
    val buildJSONString = database.jsonDataDao()?.loadJSONStringForKey(JSONDataDao.JSONDataKey.STATIC_BUILD_DATA, scopeKey)
    return if (buildJSONString == null) {
      null
    } else {
      JSONObject(buildJSONString)
    }
  }

  private fun getBuildDataFromConfig(updatesConfiguration: UpdatesConfiguration): JSONObject {
    val requestHeadersJSON = JSONObject().apply {
      for ((key, value) in updatesConfiguration.originalEmbeddedRequestHeaders) put(key, value)
    }
    val buildData = JSONObject().apply {
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY, updatesConfiguration.originalEmbeddedUpdateUrl.toString())
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY, requestHeadersJSON)
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY, updatesConfiguration.originalHasEmbeddedUpdate)
      // Without a certificate there is no code signing and the other code signing values have no
      // effect, so none of them are stored.
      updatesConfiguration.codeSigningCertificate?.let { codeSigningCertificate ->
        // The metadata is stored as the values that code signing uses, so that leaving out a
        // value and setting it to its default are the same configuration.
        val codeSigningMetadata = updatesConfiguration.codeSigningMetadata
        val codeSigningMetadataJSON = JSONObject().apply {
          put(
            CODE_SIGNING_METADATA_KEY_ID_KEY,
            codeSigningMetadata?.get(CODE_SIGNING_METADATA_KEY_ID_KEY) ?: CODE_SIGNING_METADATA_DEFAULT_KEY_ID
          )
          put(
            CODE_SIGNING_METADATA_ALGORITHM_KEY,
            codeSigningMetadata?.get(CODE_SIGNING_METADATA_ALGORITHM_KEY)
              ?: CodeSigningAlgorithm.parseFromString(null).algorithmName
          )
        }
        put(UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_CERTIFICATE, codeSigningCertificate)
        put(UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_METADATA, codeSigningMetadataJSON)
        put(
          UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_INCLUDE_MANIFEST_RESPONSE_CERTIFICATE_CHAIN,
          updatesConfiguration.codeSigningIncludeManifestResponseCertificateChain
        )
        put(
          UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_ALLOW_UNSIGNED_MANIFESTS,
          updatesConfiguration.codeSigningAllowUnsignedManifests
        )
      }
    }
    return buildData
  }

  /**
   * Fallback data specifically for migration while database data doesn't have these keys
   *
   * The code signing keys have no fallback: build data without them means that code signing was
   * off, both for a build without code signing and for data stored before these keys were tracked.
   */
  private val defaultBuildData = mapOf(
    UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY to true
  )
}
