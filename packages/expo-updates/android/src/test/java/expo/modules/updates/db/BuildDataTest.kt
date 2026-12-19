package expo.modules.updates.db

import android.content.Context
import android.net.Uri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import expo.modules.manifests.core.ExpoUpdatesManifest
import expo.modules.updates.UpdatesConfiguration
import expo.modules.updates.UpdatesConfiguration.CheckAutomaticallyConfiguration
import expo.modules.updates.codesigning.TestCertificateType
import expo.modules.updates.codesigning.getTestCertificate
import expo.modules.updates.db.dao.JSONDataDao
import expo.modules.updates.db.entity.AssetEntity
import expo.modules.updates.db.entity.UpdateEntity
import expo.modules.updates.loader.FileDownloader
import expo.modules.updates.loader.Loader
import expo.modules.updates.loader.RemoteLoader
import expo.modules.updates.loader.UpdateResponse
import expo.modules.updates.loader.UpdateResponsePart
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.manifest.ExpoUpdatesUpdate
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.mockk
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.After
import org.junit.Assert
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.File
import java.util.Date
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
class BuildDataTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  private val context: Context = ApplicationProvider.getApplicationContext()
  private val logger = UpdatesLogger(context.filesDir)
  private lateinit var database: UpdatesDatabase
  private lateinit var updatesDirectory: File
  private var nextCommitTime = 0L

  @Before
  fun setup() {
    database = Room.inMemoryDatabaseBuilder(context, UpdatesDatabase::class.java)
      .allowMainThreadQueries()
      .build()
    updatesDirectory = temporaryFolder.newFolder(".expo-internal")
  }

  @After
  fun teardown() {
    database.close()
  }

  @Test
  fun `isBuildDataConsistent should return true for same data`() {
    val sourceBuildData = createUpdatesConfiguration(
      updateUrl = "https://example.com",
      requestHeaders = mapOf(
        "expo-channel-name" to "default"
      )
    )
    val targetRequestHeader = JSONObject().apply {
      put("expo-channel-name", "default")
    }
    val targetBuildData = JSONObject().apply {
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY, "https://example.com")
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY, targetRequestHeader)
    }
    Assert.assertTrue(BuildData.isBuildDataConsistent(sourceBuildData, targetBuildData))
  }

  @Test
  fun `isBuildDataConsistent should return false for EXUpdatesRequestHeaders change`() {
    val sourceBuildData = createUpdatesConfiguration(
      updateUrl = "https://example.com",
      requestHeaders = mapOf(
        "expo-channel-name" to "default"
      )
    )
    val targetRequestHeader = JSONObject().apply {
      put("expo-channel-name", "preview")
    }
    val targetBuildData = JSONObject().apply {
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY, "https://example.com")
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY, targetRequestHeader)
    }
    Assert.assertFalse(BuildData.isBuildDataConsistent(sourceBuildData, targetBuildData))
  }

  @Test
  fun `isBuildDataConsistent support migration with new UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY key`() {
    val sourceBuildData = createUpdatesConfiguration(
      updateUrl = "https://example.com",
      requestHeaders = mapOf(
        "expo-channel-name" to "default"
      )
    )
    val targetRequestHeader = JSONObject().apply {
      put("expo-channel-name", "default")
    }
    val targetBuildData = JSONObject().apply {
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY, "https://example.com")
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY, targetRequestHeader)
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY, true)
    }
    Assert.assertTrue(BuildData.isBuildDataConsistent(sourceBuildData, targetBuildData))
  }

  @Test
  fun `isBuildDataConsistent should not overwrite existing data from the default build data`() {
    val sourceBuildData = createUpdatesConfiguration(
      updateUrl = "https://example.com",
      requestHeaders = mapOf(
        "expo-channel-name" to "default"
      ),
      hasEmbeddedUpdate = false
    )
    val targetRequestHeader = JSONObject().apply {
      put("expo-channel-name", "default")
    }
    val targetBuildData = JSONObject().apply {
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY, "https://example.com")
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY, targetRequestHeader)
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY, false)
    }
    Assert.assertTrue(BuildData.isBuildDataConsistent(sourceBuildData, targetBuildData))
  }

  @Test
  fun `signed build clears updates with no build data only once`() {
    val config = createCodeSigningConfiguration()
    Assert.assertTrue(launchClearsStoredUpdates(config))
    Assert.assertFalse(launchClearsStoredUpdates(config))
  }

  @Test
  fun `saved override does not replace embedded build data`() {
    val config = createCodeSigningConfiguration()
    BuildData.setBuildDataInDatabase(database, config)
    val override = config.copy(hasUpdatesOverride = true, requestHeaders = mapOf("expo-channel-name" to "preview"))
    Assert.assertFalse(launchClearsStoredUpdates(override))
    Assert.assertFalse(launchClearsStoredUpdates(config))
  }

  @Test
  fun `ensureBuildDataIsConsistent keeps updates when the code signing configuration is unchanged`() {
    val configurations = listOf(
      createCodeSigningConfiguration(),
      createCodeSigningConfiguration(metadata = null),
      createCodeSigningConfiguration(
        includeManifestResponseCertificateChain = true,
        allowUnsignedManifests = true
      )
    )
    for (configuration in configurations) {
      BuildData.setBuildDataInDatabase(database, configuration)
      Assert.assertFalse(launchClearsStoredUpdates(configuration))
    }
  }

  @Test
  fun `ensureBuildDataIsConsistent keeps updates when the code signing metadata is left out or set to its defaults`() {
    val configurations = listOf(
      createCodeSigningConfiguration(metadata = null),
      createCodeSigningConfiguration(metadata = emptyMap()),
      createCodeSigningConfiguration(metadata = mapOf("keyid" to "root", "alg" to "rsa-v1_5-sha256"))
    )
    BuildData.setBuildDataInDatabase(database, configurations.first())
    for (configuration in configurations) {
      Assert.assertFalse(launchClearsStoredUpdates(configuration))
    }
  }

  @Test
  fun `ensureBuildDataIsConsistent clears updates when the code signing certificate changes`() {
    assertUpdatesClearedOnce(
      storedBy = createCodeSigningConfiguration(certificate = getTestCertificate(TestCertificateType.VALID)),
      launchedWith = createCodeSigningConfiguration(certificate = getTestCertificate(TestCertificateType.CHAIN_ROOT))
    )
  }

  @Test
  fun `ensureBuildDataIsConsistent clears updates when the code signing alg changes`() {
    assertUpdatesClearedOnce(
      storedBy = createCodeSigningConfiguration(metadata = mapOf("keyid" to "main", "alg" to "rsa-v1_5-sha256")),
      launchedWith = createCodeSigningConfiguration(metadata = mapOf("keyid" to "main", "alg" to "other-alg"))
    )
  }

  @Test
  fun `ensureBuildDataIsConsistent clears updates when the code signing keyid changes`() {
    assertUpdatesClearedOnce(
      storedBy = createCodeSigningConfiguration(metadata = mapOf("keyid" to "main", "alg" to "rsa-v1_5-sha256")),
      launchedWith = createCodeSigningConfiguration(metadata = mapOf("keyid" to "other", "alg" to "rsa-v1_5-sha256"))
    )
  }

  @Test
  fun `ensureBuildDataIsConsistent clears updates when codeSigningIncludeManifestResponseCertificateChain changes`() {
    assertUpdatesClearedOnce(
      storedBy = createCodeSigningConfiguration(includeManifestResponseCertificateChain = false),
      launchedWith = createCodeSigningConfiguration(includeManifestResponseCertificateChain = true)
    )
  }

  @Test
  fun `ensureBuildDataIsConsistent clears updates when codeSigningAllowUnsignedManifests changes`() {
    assertUpdatesClearedOnce(
      storedBy = createCodeSigningConfiguration(allowUnsignedManifests = false),
      launchedWith = createCodeSigningConfiguration(allowUnsignedManifests = true)
    )
  }

  @Test
  fun `ensureBuildDataIsConsistent clears updates when code signing is turned on`() {
    val configuration = createCodeSigningConfiguration()
    setBuildDataWithoutCodeSigningKeysInDatabase(configuration)

    Assert.assertTrue(launchClearsStoredUpdates(configuration))
    // The first launch stored the code signing values, so the updates this build downloads are kept.
    Assert.assertFalse(launchClearsStoredUpdates(configuration))
  }

  @Test
  fun `ensureBuildDataIsConsistent clears updates when code signing is turned off`() {
    assertUpdatesClearedOnce(
      storedBy = createCodeSigningConfiguration(),
      launchedWith = createCodeSigningConfiguration(certificate = null)
    )
  }

  @Test
  fun `ensureBuildDataIsConsistent keeps updates when there is no code signing and the stored build data has no code signing keys`() {
    val configurations = listOf(
      createCodeSigningConfiguration(certificate = null, metadata = emptyMap()),
      // Without a certificate there is no code signing, whatever the other values are.
      createCodeSigningConfiguration(certificate = null, allowUnsignedManifests = true)
    )
    for (configuration in configurations) {
      setBuildDataWithoutCodeSigningKeysInDatabase(configuration)
      Assert.assertFalse(launchClearsStoredUpdates(configuration))
    }
  }

  @Test
  fun `ensureBuildDataIsConsistent deletes the stored assets and their files when it clears updates`() {
    BuildData.setBuildDataInDatabase(database, createCodeSigningConfiguration(allowUnsignedManifests = true))
    val assetFile = storeUpdateWithAsset(key = "bundle")

    BuildData.ensureBuildDataIsConsistent(createCodeSigningConfiguration(), database, updatesDirectory, logger)

    Assert.assertTrue(database.assetDao().loadAllAssets().isEmpty())
    Assert.assertFalse(assetFile.exists())
  }

  @Test
  fun `ensureBuildDataIsConsistent finishes when the file of a stored asset cannot be deleted`() {
    val configuration = createCodeSigningConfiguration()
    BuildData.setBuildDataInDatabase(database, createCodeSigningConfiguration(allowUnsignedManifests = true))
    val assetFile = storeUpdateWithAsset(key = "bundle")
    // A directory that is not empty cannot be deleted.
    assetFile.delete()
    File(assetFile, "child").apply { parentFile!!.mkdir() }.writeText("")

    BuildData.ensureBuildDataIsConsistent(configuration, database, updatesDirectory, logger)

    Assert.assertTrue(assetFile.exists())
    Assert.assertTrue(database.assetDao().loadAllAssets().isEmpty())
    val storedBuildData = BuildData.getBuildDataFromDatabase(database, configuration.scopeKey)!!
    Assert.assertTrue(BuildData.isBuildDataConsistent(configuration, storedBuildData))
  }

  @Test
  fun `an update loaded after updates were cleared downloads an asset that has the key of a cleared asset`() = runTest {
    // Loading an update reads the embedded update, and the test application has none.
    val configuration = createCodeSigningConfiguration(hasEmbeddedUpdate = false)
    BuildData.setBuildDataInDatabase(
      database,
      createCodeSigningConfiguration(allowUnsignedManifests = true, hasEmbeddedUpdate = false)
    )
    storeUpdateWithAsset(key = "bundle")
    BuildData.ensureBuildDataIsConsistent(configuration, database, updatesDirectory, logger)

    val manifest = JSONObject(
      """
      {
        "id": "0754dad0-d200-d634-113c-ef1f26106028",
        "createdAt": "2021-11-23T00:57:14.437Z",
        "runtimeVersion": "1.0.0",
        "launchAsset": {
          "key": "bundle",
          "contentType": "application/javascript",
          "url": "https://example.com/bundle",
          "hash": "hash-of-the-bundle-of-the-new-update"
        },
        "assets": [],
        "metadata": {},
        "extra": {}
      }
      """
    )
    val update = ExpoUpdatesUpdate.fromExpoUpdatesManifest(ExpoUpdatesManifest(manifest), null, configuration)
    val fileDownloader = mockk<FileDownloader>()
    coEvery { fileDownloader.downloadRemoteUpdate(any()) } returns UpdateResponse(
      responseHeaderData = null,
      manifestUpdateResponsePart = UpdateResponsePart.ManifestUpdateResponsePart(update),
      directiveUpdateResponsePart = null
    )
    coEvery { fileDownloader.downloadAsset(any(), any(), any(), any(), any(), any(), any()) } answers {
      FileDownloader.AssetDownloadResult(firstArg(), true)
    }

    RemoteLoader(
      context,
      configuration,
      logger,
      database,
      fileDownloader,
      updatesDirectory,
      null,
      CoroutineScope(SupervisorJob() + UnconfinedTestDispatcher())
    ).load {
      Loader.OnUpdateResponseLoadedResult(shouldDownloadManifestIfPresentInResponse = true)
    }

    coVerify(exactly = 1) {
      fileDownloader.downloadAsset(match { it.key == "bundle" }, any(), any(), any(), any(), any(), any())
    }
  }

  private fun assertUpdatesClearedOnce(storedBy: UpdatesConfiguration, launchedWith: UpdatesConfiguration) {
    BuildData.setBuildDataInDatabase(database, storedBy)

    Assert.assertTrue(launchClearsStoredUpdates(launchedWith))
    Assert.assertFalse(launchClearsStoredUpdates(launchedWith))
  }

  /**
   * Stores an update, runs the check that runs on launch, and returns whether the update is gone.
   */
  private fun launchClearsStoredUpdates(configuration: UpdatesConfiguration): Boolean {
    val update = UpdateEntity(UUID.randomUUID(), Date(nextCommitTime++), "1.0.0", configuration.scopeKey, JSONObject(), null, null)
    database.updateDao().insertUpdate(update)

    BuildData.ensureBuildDataIsConsistent(configuration, database, updatesDirectory, logger)

    return database.updateDao().loadAllUpdates().isEmpty()
  }

  /**
   * Stores an update with one asset the way a finished download leaves them, and returns the file of the asset.
   */
  private fun storeUpdateWithAsset(key: String): File {
    val update = UpdateEntity(UUID.randomUUID(), Date(), "1.0.0", "https://example.com", JSONObject(), null, null)
    database.updateDao().insertUpdate(update)

    val assetFile = File(updatesDirectory, key).apply { writeText("stored by the previous build") }
    val asset = AssetEntity(key, null).apply {
      relativePath = key
      isLaunchAsset = true
    }
    database.assetDao().insertAssets(listOf(asset), update)
    return assetFile
  }

  /**
   * Stores the build data in the form that versions of expo-updates without the code signing keys wrote.
   */
  private fun setBuildDataWithoutCodeSigningKeysInDatabase(configuration: UpdatesConfiguration) {
    val buildData = JSONObject().apply {
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY, configuration.updateUrl.toString())
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY, JSONObject(configuration.requestHeaders))
      put(UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY, configuration.hasEmbeddedUpdate)
    }
    database.jsonDataDao()!!.setJSONStringForKey(
      JSONDataDao.JSONDataKey.STATIC_BUILD_DATA,
      buildData.toString(),
      configuration.scopeKey
    )
  }

  private fun createCodeSigningConfiguration(
    certificate: String? = getTestCertificate(TestCertificateType.VALID),
    metadata: Map<String, String>? = mapOf("keyid" to "main", "alg" to "rsa-v1_5-sha256"),
    includeManifestResponseCertificateChain: Boolean = false,
    allowUnsignedManifests: Boolean = false,
    hasEmbeddedUpdate: Boolean = true
  ): UpdatesConfiguration {
    return createUpdatesConfiguration(
      updateUrl = "https://example.com",
      requestHeaders = mapOf(
        "expo-channel-name" to "default"
      ),
      hasEmbeddedUpdate = hasEmbeddedUpdate,
      codeSigningCertificate = certificate,
      codeSigningMetadata = metadata,
      codeSigningIncludeManifestResponseCertificateChain = includeManifestResponseCertificateChain,
      codeSigningAllowUnsignedManifests = allowUnsignedManifests
    )
  }

  private fun createUpdatesConfiguration(
    updateUrl: String,
    requestHeaders: Map<String, String>,
    hasEmbeddedUpdate: Boolean = true,
    codeSigningCertificate: String? = null,
    codeSigningMetadata: Map<String, String>? = emptyMap(),
    codeSigningIncludeManifestResponseCertificateChain: Boolean = false,
    codeSigningAllowUnsignedManifests: Boolean = false
  ): UpdatesConfiguration {
    return UpdatesConfiguration(
      scopeKey = updateUrl,
      updateUrl = Uri.parse(updateUrl),
      originalEmbeddedUpdateUrl = Uri.parse(updateUrl),
      runtimeVersionRaw = "1.0.0",
      launchWaitMs = 0,
      checkOnLaunch = CheckAutomaticallyConfiguration.ALWAYS,
      hasEmbeddedUpdate = hasEmbeddedUpdate,
      originalHasEmbeddedUpdate = hasEmbeddedUpdate,
      requestHeaders = requestHeaders,
      originalEmbeddedRequestHeaders = requestHeaders,
      codeSigningCertificate = codeSigningCertificate,
      codeSigningMetadata = codeSigningMetadata,
      codeSigningIncludeManifestResponseCertificateChain = codeSigningIncludeManifestResponseCertificateChain,
      codeSigningAllowUnsignedManifests = codeSigningAllowUnsignedManifests,
      enableExpoUpdatesProtocolV0CompatibilityMode = false,
      disableAntiBrickingMeasures = false,
      enableBsdiffPatchSupport = false,
      hasUpdatesOverride = false,
      cachedOverrideMap = emptyMap()
    )
  }
}
