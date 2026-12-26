package expo.modules.updates.loader

import android.content.Context
import expo.modules.updates.BuildConfig
import expo.modules.updates.UpdatesConfiguration
import expo.modules.updates.db.entity.AssetEntity
import expo.modules.updates.db.UpdatesDatabase
import expo.modules.updates.UpdatesUtils
import expo.modules.updates.db.entity.UpdateEntity
import expo.modules.updates.launcher.DatabaseLauncher
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.manifest.EmbeddedManifestUtils
import expo.modules.updates.manifest.ManifestMetadata
import expo.modules.updates.selectionpolicy.SelectionPolicy
import expo.modules.updates.utils.AndroidResourceAssetUtils
import expo.modules.updatesinterface.UpdatesLogMessage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import java.io.File
import java.io.FileNotFoundException
import java.lang.AssertionError
import java.lang.Exception
import java.util.*

/**
 * Subclass of [Loader] which handles embedded update assets
 *
 * @param shouldCopyEmbeddedAssets if true, copying the embedded update's assets into the expo-updates cache location.
 *   Rather than launching the embedded update directly from its location in the app bundle/apk, we
 *   first try to read it into the expo-updates cache and database and launch it like any other
 *   update. The benefits of this include (a) a single code path for launching most updates and (b)
 *   assets included in embedded updates and copied into the cache in this way do not need to be
 *   re-downloaded if included in future updates.
 */
class EmbeddedLoader internal constructor(
  context: Context,
  private val configuration: UpdatesConfiguration,
  logger: UpdatesLogger,
  database: UpdatesDatabase,
  updatesDirectory: File,
  private val loaderFiles: LoaderFiles,
  private val shouldCopyEmbeddedAssets: Boolean = BuildConfig.EX_UPDATES_COPY_EMBEDDED_ASSETS,
  scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
) : Loader(
  context,
  configuration,
  logger,
  database,
  updatesDirectory,
  loaderFiles,
  scope
) {

  constructor(
    context: Context,
    configuration: UpdatesConfiguration,
    logger: UpdatesLogger,
    database: UpdatesDatabase,
    updatesDirectory: File,
    scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  ) : this(context, configuration, logger, database, updatesDirectory, LoaderFiles(), scope = scope)

  override suspend fun loadRemoteUpdate(
    database: UpdatesDatabase,
    configuration: UpdatesConfiguration
  ): UpdateResponse {
    val update = loaderFiles.readEmbeddedUpdate(this.context, this.configuration)
    return if (update != null) {
      UpdateResponse(
        responseHeaderData = null,
        manifestUpdateResponsePart = UpdateResponsePart.ManifestUpdateResponsePart(update),
        directiveUpdateResponsePart = null
      )
    } else {
      throw Exception("Embedded manifest is null")
    }
  }

  override suspend fun loadAsset(
    assetEntity: AssetEntity,
    updatesDirectory: File,
    configuration: UpdatesConfiguration,
    requestedUpdate: UpdateEntity?,
    embeddedUpdate: UpdateEntity?
  ): FileDownloader.AssetDownloadResult {
    if (!shouldCopyEmbeddedAssets) {
      assetEntity.downloadTime = Date()
      assetEntity.relativePath = AndroidResourceAssetUtils.createEmbeddedFilenameForAsset(assetEntity)
      // Passing `isNew=true` aka `AssetLoadResult.FINISHED` to the callback,
      // because we assume embedded asset is always existed without filesystem out of sync.
      return FileDownloader.AssetDownloadResult(assetEntity, true)
    }

    val filename = UpdatesUtils.createFilenameForAsset(assetEntity)
    val destination = File(updatesDirectory, filename)

    if (loaderFiles.fileExists(context, updatesDirectory, filename)) {
      assetEntity.relativePath = filename
      return FileDownloader.AssetDownloadResult(assetEntity, false)
    } else {
      try {
        assetEntity.hash = loaderFiles.copyAssetAndGetHash(assetEntity, destination, context)
        assetEntity.downloadTime = Date()
        assetEntity.relativePath = filename
        return FileDownloader.AssetDownloadResult(assetEntity, true)
      } catch (e: FileNotFoundException) {
        throw AssertionError(
          "APK bundle must contain the expected embedded asset " +
            if (assetEntity.embeddedAssetFilename != null) {
              assetEntity.embeddedAssetFilename
            } else {
              assetEntity.resourcesFilename
            }
        )
      }
    }
  }

  companion object {
    const val BUNDLE_FILENAME = "app.bundle"
    const val BARE_BUNDLE_FILENAME = "index.android.bundle"

    /**
     * Adds the embedded update to the database if the selection policy prefers it to the update that
     * [launcher] selects now. Startup and relaunch both call this before they launch from the
     * database, so that both can select the embedded update. Logs and ignores a failure to add it.
     */
    internal suspend fun loadEmbeddedUpdateIfNeeded(
      context: Context,
      configuration: UpdatesConfiguration,
      logger: UpdatesLogger,
      database: UpdatesDatabase,
      updatesDirectory: File,
      selectionPolicy: SelectionPolicy,
      launcher: DatabaseLauncher,
      scope: CoroutineScope
    ) {
      if (!configuration.hasEmbeddedUpdate) {
        return
      }
      // if the embedded update should be launched (e.g. if it's newer than any other update we have
      // in the database, which can happen if the app binary is updated), load it into the database
      // so we can launch it
      val embeddedUpdate =
        EmbeddedManifestUtils.getEmbeddedUpdate(context, configuration)!!.updateEntity
      val launchableUpdate = launcher.getLaunchableUpdate(database)
      val manifestFilters = ManifestMetadata.getManifestFilters(database, configuration, logger)
      if (!selectionPolicy.shouldLoadNewUpdate(embeddedUpdate, launchableUpdate, manifestFilters)) {
        return
      }
      try {
        val embeddedLoader = EmbeddedLoader(context, configuration, logger, database, updatesDirectory, scope)
        embeddedLoader.load { _ ->
          OnUpdateResponseLoadedResult(shouldDownloadManifestIfPresentInResponse = true)
        }
      } catch (e: CancellationException) {
        throw e
      } catch (e: Exception) {
        logger.error(UpdatesLogMessage.EmbeddedUpdateCopyFailed, e)
      }
    }
  }
}
