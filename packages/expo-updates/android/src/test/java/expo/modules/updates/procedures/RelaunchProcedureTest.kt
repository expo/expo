package expo.modules.updates.procedures

import android.content.Context
import android.net.Uri
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import expo.modules.manifests.core.EmbeddedManifest
import expo.modules.updates.UpdatesConfiguration
import expo.modules.updates.UpdatesConfiguration.CheckAutomaticallyConfiguration
import expo.modules.updates.db.UpdatesDatabase
import expo.modules.updates.db.dao.JSONDataDao
import expo.modules.updates.db.entity.AssetEntity
import expo.modules.updates.db.entity.UpdateEntity
import expo.modules.updates.db.enums.UpdateStatus
import expo.modules.updates.launcher.Launcher
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.manifest.EmbeddedManifestUtils
import expo.modules.updates.manifest.EmbeddedUpdate
import expo.modules.updates.selectionpolicy.SelectionPolicyFactory
import expo.modules.updates.statemachine.UpdatesStateEvent
import expo.modules.updates.statemachine.UpdatesStateValue
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkObject
import io.mockk.mockkStatic
import io.mockk.unmockkAll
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
import java.util.Date
import java.util.UUID

@RunWith(RobolectricTestRunner::class)
class RelaunchProcedureTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  private val context: Context = ApplicationProvider.getApplicationContext()
  private lateinit var database: UpdatesDatabase

  private val procedureContext = object : StateMachineProcedure.ProcedureContext {
    override fun processStateEvent(event: UpdatesStateEvent) {}

    @Deprecated("Avoid needing to access current state to know how to transition to next state")
    override fun getCurrentState() = UpdatesStateValue.Restarting
    override fun resetStateAfterRestart() {}
    override fun onComplete() {}
  }

  @Before
  fun setup() {
    database = Room.inMemoryDatabaseBuilder(context, UpdatesDatabase::class.java)
      .allowMainThreadQueries()
      .build()
    mockkStatic(::resolveReactHostForRestart)
    every { resolveReactHostForRestart(any()) } returns mockk(relaxed = true)
  }

  @After
  fun teardown() {
    database.close()
    unmockkAll()
  }

  @Test
  fun `run adds the embedded update when no stored update matches the manifest filters`() = runTest {
    val config = createUpdatesConfiguration()

    // The test APK has no app.manifest, so return the embedded update directly.
    val embeddedUpdate = EmbeddedUpdate.fromEmbeddedManifest(
      EmbeddedManifest(
        JSONObject()
          .put("id", "0eef8214-4833-4089-9dff-b4138a14f196")
          .put("commitTime", 1609975977832)
      ),
      config
    )
    mockkObject(EmbeddedManifestUtils)
    every { EmbeddedManifestUtils.getEmbeddedUpdate(any(), any()) } returns embeddedUpdate
    every { EmbeddedManifestUtils.getOriginalEmbeddedUpdate(any(), any()) } returns embeddedUpdate

    // A newer update from another channel. Startup launched it and did not add the embedded update,
    // because the stored update was newer. Then a server response changed the manifest filters.
    val storedUpdate = UpdateEntity(
      UUID.randomUUID(),
      Date(),
      config.runtimeVersionRaw!!,
      config.scopeKey,
      JSONObject().put("metadata", JSONObject().put("channel", "preview")),
      null,
      null
    ).apply {
      status = UpdateStatus.READY
    }
    database.updateDao().insertUpdate(storedUpdate)
    database.assetDao().insertAssets(
      listOf(
        AssetEntity("stored-bundle", "js").apply {
          isLaunchAsset = true
          relativePath = "stored-bundle.js"
        }
      ),
      storedUpdate
    )
    database.jsonDataDao()!!.setMultipleFields(
      mapOf(JSONDataDao.JSONDataKey.MANIFEST_FILTERS to JSONObject().put("channel", "production").toString()),
      config.scopeKey
    )

    var launchSucceeded = false
    var launchError: Exception? = null
    val selectionPolicy = SelectionPolicyFactory.createFilterAwarePolicy(config.getRuntimeVersion(), config)
    val procedure = RelaunchProcedure(
      context,
      null,
      config,
      UpdatesLogger(context.filesDir),
      database,
      temporaryFolder.newFolder(".expo-internal"),
      mockk(relaxed = true),
      selectionPolicy,
      { mockk(relaxed = true) },
      {},
      shouldRunReaper = false,
      reloadScreenManager = null,
      callback = object : Launcher.LauncherCallback {
        override fun onFailure(e: Exception) {
          launchError = e
        }
        override fun onSuccess() {
          launchSucceeded = true
        }
      }
    )
    procedure.run(procedureContext)

    val registeredUpdate = database.updateDao().loadUpdateWithId(embeddedUpdate.updateEntity.id)
    Assert.assertNotNull(registeredUpdate)
    Assert.assertNull(launchError)
    Assert.assertTrue(launchSucceeded)
  }

  private fun createUpdatesConfiguration(): UpdatesConfiguration {
    val requestHeaders = mapOf("expo-channel-name" to "production")
    return UpdatesConfiguration(
      scopeKey = "test-scope",
      updateUrl = Uri.parse("https://example.com"),
      originalEmbeddedUpdateUrl = Uri.parse("https://example.com"),
      runtimeVersionRaw = "1.0.0",
      launchWaitMs = 0,
      checkOnLaunch = CheckAutomaticallyConfiguration.ALWAYS,
      hasEmbeddedUpdate = true,
      originalHasEmbeddedUpdate = true,
      requestHeaders = requestHeaders,
      originalEmbeddedRequestHeaders = requestHeaders,
      codeSigningCertificate = null,
      codeSigningMetadata = emptyMap(),
      codeSigningIncludeManifestResponseCertificateChain = false,
      codeSigningAllowUnsignedManifests = false,
      enableExpoUpdatesProtocolV0CompatibilityMode = false,
      disableAntiBrickingMeasures = false,
      enableBsdiffPatchSupport = false,
      hasUpdatesOverride = false,
      cachedOverrideMap = emptyMap()
    )
  }
}
