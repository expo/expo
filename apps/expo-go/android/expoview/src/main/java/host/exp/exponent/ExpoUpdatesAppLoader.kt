// Copyright 2015-present 650 Industries. All rights reserved.
package host.exp.exponent

import android.content.Context
import android.net.Uri
import android.text.TextUtils
import android.util.Log
import expo.modules.core.utilities.EmulatorUtilities
import expo.modules.easclient.EASClientID
import expo.modules.updates.UpdatesConfiguration
import expo.modules.updates.UpdatesUtils
import expo.modules.updates.db.UpdatesDatabase
import expo.modules.updates.db.entity.UpdateEntity
import expo.modules.updates.launcher.Launcher
import expo.modules.updates.loader.FileDownloader
import expo.modules.updates.loader.LoaderTask
import expo.modules.updates.loader.LoaderTask.LoaderTaskCallback
import expo.modules.updates.loader.LoaderTask.RemoteUpdateStatus
import expo.modules.updates.manifest.Update
import expo.modules.manifests.core.Manifest
import expo.modules.updates.codesigning.CODE_SIGNING_METADATA_ALGORITHM_KEY
import expo.modules.updates.codesigning.CODE_SIGNING_METADATA_KEY_ID_KEY
import expo.modules.updates.codesigning.CodeSigningAlgorithm
import expo.modules.updates.logging.UpdatesLogger
import expo.modules.updates.selectionpolicy.LoaderSelectionPolicyFilterAware
import expo.modules.updates.selectionpolicy.ReaperSelectionPolicyDevelopmentClient
import expo.modules.updates.selectionpolicy.SelectionPolicy
import host.exp.exponent.di.NativeModuleDepsProvider
import host.exp.exponent.exceptions.ManifestException
import host.exp.exponent.kernel.ExperienceKey
import host.exp.exponent.kernel.ExpoViewKernel
import host.exp.exponent.kernel.Kernel
import host.exp.exponent.kernel.KernelConfig
import host.exp.exponent.services.SessionRepository
import host.exp.exponent.storage.ExponentSharedPreferences
import host.exp.exponent.utils.HermesBundleUtils
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.net.URI
import javax.inject.Inject
import kotlin.time.DurationUnit
import kotlin.time.toDuration

private const val UPDATE_AVAILABLE_EVENT = "updateAvailable"
private const val UPDATE_NO_UPDATE_AVAILABLE_EVENT = "noUpdateAvailable"
private const val UPDATE_ERROR_EVENT = "error"
private val EAS_UPDATE_HOSTS = setOf("u.expo.dev", "staging-u.expo.dev")

/**
 * Entry point to expo-updates in Expo Go. Fulfills many of the
 * purposes of [UpdatesController] along with serving as an interface to the rest of the kernel.
 *
 * Dynamically generates a configuration object with the correct scope key, and then, like
 * [UpdatesController], delegates to an instance of [LoaderTask] to start the process of loading and
 * launching an update, and responds appropriately depending on the callbacks that are invoked.
 *
 * Multiple instances of ExpoUpdatesAppLoader can exist at a time; instances are retained by
 * [Kernel].
 */
class ExpoUpdatesAppLoader @JvmOverloads constructor(
  private val manifestUrl: String,
  private val callback: AppLoaderCallback,
  private val useCacheOnly: Boolean = false,
  private val loaderScope: CoroutineScope = CoroutineScope(Dispatchers.IO)
) {
  @Inject
  lateinit var exponentSharedPreferences: ExponentSharedPreferences

  @Inject
  lateinit var sessionRepository: SessionRepository

  @Inject
  lateinit var database: UpdatesDatabase

  @Inject
  lateinit var kernel: Kernel

  enum class AppLoaderStatus {
    CHECKING_FOR_UPDATE,
    DOWNLOADING_NEW_UPDATE
  }

  var isUpToDate = true
    private set
  var status: AppLoaderStatus? = null
    private set(value) {
      field = value
      callback.updateStatus(value)
    }

  var shouldShowAppLoaderStatus = true
    private set
  private var isStarted = false
  private var startupStartTimeMillis: Long? = null
  private var startupEndTimeMillis: Long? = null
  val launchDuration
    get() = startupStartTimeMillis?.let { start ->
      startupEndTimeMillis?.let { end ->
        (end - start).toDuration(
          DurationUnit.MILLISECONDS
        )
      }
    }

  interface AppLoaderCallback {
    fun onOptimisticManifest(optimisticManifest: Manifest)
    fun onManifestCompleted(manifest: Manifest)
    fun onBundleCompleted(localBundlePath: String)
    fun emitEvent(params: JSONObject)
    fun updateStatus(status: AppLoaderStatus?)
    fun onError(e: Exception)
  }

  lateinit var updatesConfiguration: UpdatesConfiguration
    private set

  lateinit var launcher: Launcher
    private set

  fun start(context: Context) {
    check(!isStarted) { "AppLoader for $manifestUrl was started twice. AppLoader.start() may only be called once per instance." }
    isStarted = true
    startupStartTimeMillis = System.currentTimeMillis()
    status = AppLoaderStatus.CHECKING_FOR_UPDATE
    kernel.addAppLoaderForManifestUrl(manifestUrl, this)

    val httpManifestUrl = ExponentManifest.httpManifestUrl(manifestUrl)
    // Projects on EAS Update have an owner, so they need no challenge.
    val anonymousScopeKeyChallenge = if (httpManifestUrl.host in EAS_UPDATE_HOSTS) {
      null
    } else {
      AnonymousScopeKey.createChallenge()
    }

    val configMap = mutableMapOf<String, Any>().apply {
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_UPDATE_URL_KEY] = httpManifestUrl
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_SCOPE_KEY_KEY] = httpManifestUrl.toString()
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_HAS_EMBEDDED_UPDATE_KEY] = false
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_ENABLED_KEY] = true
      if (useCacheOnly) {
        this[UpdatesConfiguration.UPDATES_CONFIGURATION_CHECK_ON_LAUNCH_KEY] = "NEVER"
        this[UpdatesConfiguration.UPDATES_CONFIGURATION_LAUNCH_WAIT_MS_KEY] = 0
      } else {
        this[UpdatesConfiguration.UPDATES_CONFIGURATION_CHECK_ON_LAUNCH_KEY] = "ALWAYS"
        this[UpdatesConfiguration.UPDATES_CONFIGURATION_LAUNCH_WAIT_MS_KEY] = 60000
      }
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY] = requestHeaders(httpManifestUrl, anonymousScopeKeyChallenge)
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_RUNTIME_VERSION_KEY] = "exposdk:${Constants.SDK_VERSION}"
      // in Expo Go, embed the Expo Root Certificate and get the Expo Go intermediate certificate and development certificates from the multipart manifest response part
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_CERTIFICATE] = context.assets.open("expo-root.pem").readBytes().decodeToString()
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_METADATA] = mapOf(
        CODE_SIGNING_METADATA_KEY_ID_KEY to "expo-root",
        CODE_SIGNING_METADATA_ALGORITHM_KEY to CodeSigningAlgorithm.RSA_SHA256.algorithmName
      )
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_INCLUDE_MANIFEST_RESPONSE_CERTIFICATE_CHAIN] = true
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_CODE_SIGNING_ALLOW_UNSIGNED_MANIFESTS] = true
      // in Expo Go, ignore directives in manifest responses and require a manifest. the current directives (no update available, roll back) don't have any practical use outside of apps that use the library directly.
      this[UpdatesConfiguration.UPDATES_CONFIGURATION_ENABLE_EXPO_UPDATES_PROTOCOL_V0_COMPATIBILITY_MODE] = true
    }.toMap()

    val configuration = UpdatesConfiguration(null, configMap)
    val sdkVersionsList = listOf(Constants.SDK_VERSION, RNObject.UNVERSIONED).flatMap {
      listOf(it, "exposdk:$it")
    }
    val selectionPolicy = SelectionPolicy(
      ExpoGoLauncherSelectionPolicyFilterAware(sdkVersionsList),
      LoaderSelectionPolicyFilterAware(configuration, setOf(AnonymousScopeKey.CHALLENGE_HEADER)),
      ReaperSelectionPolicyDevelopmentClient()
    )
    val directory: File = try {
      UpdatesUtils.getOrCreateUpdatesDirectory(context)
    } catch (e: Exception) {
      callback.onError(e)
      return
    }
    val logger = UpdatesLogger(context.filesDir)
    val fileDownloader = FileDownloader(
      context.filesDir,
      EASClientID(context).uuid.toString(),
      configuration,
      logger,
      database
    )
    loaderScope.launch {
      startLoaderTask(configuration, fileDownloader, directory, selectionPolicy, context, logger)
    }
  }

  private suspend fun startLoaderTask(
    configuration: UpdatesConfiguration,
    fileDownloader: FileDownloader,
    directory: File,
    selectionPolicy: SelectionPolicy,
    context: Context,
    logger: UpdatesLogger
  ) {
    updatesConfiguration = configuration
    LoaderTask(
      context,
      configuration,
      database,
      directory,
      fileDownloader,
      selectionPolicy,
      logger,
      object : LoaderTaskCallback {
        private var didAbort = false
        override fun onFailure(e: Exception) {
          if (didAbort) {
            return
          }
          this@ExpoUpdatesAppLoader.startupEndTimeMillis = System.currentTimeMillis()
          var exception = e
          try {
            val errorJson = JSONObject(e.message!!)
            exception = ManifestException(e, manifestUrl, errorJson)
          } catch (ex: Exception) {
            // do nothing, expected if the error payload does not come from a conformant server
          }
          callback.onError(exception)
        }

        override fun onFinishedAllLoading() {}

        override fun onCachedUpdateLoaded(update: UpdateEntity): Boolean {
          val manifest = Manifest.fromManifestJson(update.manifest)
          setShouldShowAppLoaderStatus(manifest)
          if (manifest.isUsingDeveloperTool()) {
            return false
          } else {
            try {
              val experienceKey = ExperienceKey.fromManifest(manifest)
              // if previous run of this app failed due to a loading error, we want to make sure to check for remote updates
              val experienceMetadata = exponentSharedPreferences.getExperienceMetadata(experienceKey)
              if (experienceMetadata != null && experienceMetadata.optBoolean(
                  ExponentSharedPreferences.EXPERIENCE_METADATA_LOADING_ERROR
                )
              ) {
                return false
              }
            } catch (e: Exception) {
              return true
            }
          }
          return true
        }

        override fun onRemoteUpdateManifestResponseUpdateLoaded(update: Update) {
          // expo-cli does not always respect our SDK version headers and respond with a compatible update or an error
          // so we need to check the compatibility here
          val sdkVersion = update.manifest.getExpoGoSDKVersion()
          if (!isValidSdkVersion(sdkVersion)) {
            callback.onError(formatExceptionForIncompatibleSdk(sdkVersion))
            didAbort = true
            return
          }
          // Expo Go shows the optimistic manifest before the update loads, so it checks the manifest first.
          try {
            processManifestJson(
              JSONObject(update.manifest.getRawJson().toString()),
              update.updateEntity?.requestHeaders?.get(AnonymousScopeKey.CHALLENGE_HEADER)
            )
          } catch (e: Exception) {
            callback.onError(e)
            didAbort = true
            return
          }
          setShouldShowAppLoaderStatus(update.manifest)
          callback.onOptimisticManifest(update.manifest)
          status = AppLoaderStatus.DOWNLOADING_NEW_UPDATE
        }

        override fun onSuccess(launcher: Launcher, isUpToDate: Boolean) {
          if (didAbort) {
            return
          }
          this@ExpoUpdatesAppLoader.startupEndTimeMillis = System.currentTimeMillis()
          this@ExpoUpdatesAppLoader.launcher = launcher
          this@ExpoUpdatesAppLoader.isUpToDate = isUpToDate
          try {
            val launchedUpdate = launcher.launchedUpdate!!
            // expo-updates keeps the headers of the request that downloaded the update, so this is the challenge of that request.
            val anonymousScopeKeyChallenge = launchedUpdate.requestHeaders?.get(AnonymousScopeKey.CHALLENGE_HEADER)
            val manifestJson = processManifestJson(launchedUpdate.manifest, anonymousScopeKeyChallenge)
            val manifest = Manifest.fromManifestJson(manifestJson)
            callback.onManifestCompleted(manifest)

            // ReactAndroid will load the bundle on its own in development mode
            if (!manifest.isDevelopmentMode()) {
              val launchAssetFile = launcher.launchAssetFile!!
              val isEasUpdate = runCatching { URI(manifestUrl).host }
                .getOrNull()
                ?.let(EAS_UPDATE_HOSTS::contains) == true
              if (!isEasUpdate && HermesBundleUtils.isHermesBundle(File(launchAssetFile))) {
                val errorJson = JSONObject().apply {
                  put("errorCode", "EXPERIENCE_HERMES_BUNDLE_NOT_SUPPORTED")
                  put("message", "Hermes bytecode bundle is not supported by Expo Go")
                }
                throw ManifestException(null, manifestUrl, errorJson)
              }
              callback.onBundleCompleted(launchAssetFile)
            }
          } catch (e: Exception) {
            callback.onError(e)
          }
        }

        override fun onRemoteUpdateFinished(
          status: RemoteUpdateStatus,
          update: UpdateEntity?,
          exception: Exception?
        ) {
          if (didAbort) {
            return
          }
          try {
            val jsonParams = JSONObject()
            when (status) {
              RemoteUpdateStatus.ERROR -> {
                if (exception == null) {
                  throw AssertionError("Background update with error status must have a nonnull exception object")
                }
                jsonParams.put("type", UPDATE_ERROR_EVENT)
                jsonParams.put("message", exception.message)
              }
              RemoteUpdateStatus.UPDATE_AVAILABLE -> {
                if (update == null) {
                  throw AssertionError("Background update with error status must have a nonnull update object")
                }
                jsonParams.put("type", UPDATE_AVAILABLE_EVENT)
                jsonParams.put("manifestString", update.manifest.toString())
              }
              RemoteUpdateStatus.NO_UPDATE_AVAILABLE -> {
                jsonParams.put("type", UPDATE_NO_UPDATE_AVAILABLE_EVENT)
              }
            }
            callback.emitEvent(jsonParams)
          } catch (e: Exception) {
            Log.e(TAG, "Failed to emit event to JS", e)
          }
        }
      },
      CoroutineScope(Dispatchers.IO)
    ).start()
  }

  private fun setShouldShowAppLoaderStatus(manifest: Manifest) {
    // we don't want to show the cached experience alert when Updates.reloadAsync() is called
    if (useCacheOnly) {
      shouldShowAppLoaderStatus = false
      return
    }
    shouldShowAppLoaderStatus = !manifest.isDevelopmentSilentLaunch()
  }

  private fun requestHeaders(manifestUrl: Uri, anonymousScopeKeyChallenge: String?): Map<String, String?> =
    requestHeaders(manifestUrl, ExpoViewKernel.instance.versionName, anonymousScopeKeyChallenge)

  // XDL expects the full "exponent-" header names
  internal fun requestHeaders(manifestUrl: Uri, versionName: String?, anonymousScopeKeyChallenge: String? = null): Map<String, String?> {
    val headers = mutableMapOf<String, String>()
    headers["Expo-Updates-Environment"] = clientEnvironment
    headers["Expo-Client-Environment"] = clientEnvironment
    headers.putAll(getForwardedHeaders(manifestUrl))
    if (anonymousScopeKeyChallenge != null) {
      headers[AnonymousScopeKey.CHALLENGE_HEADER] = anonymousScopeKeyChallenge
    }
    if (versionName != null) {
      headers["Exponent-Version"] = versionName
    }
    val sessionSecret = sessionRepository.getActiveSessionSecret()
    if (sessionSecret != null) {
      headers["Expo-Session"] = sessionSecret
    }

    // XDL expects the full "exponent-" header names
    headers["Exponent-Accept-Signature"] = "true"
    headers["Exponent-Platform"] = "android"
    if (KernelConfig.FORCE_UNVERSIONED_PUBLISHED_EXPERIENCES) {
      headers["Exponent-SDK-Version"] = "UNVERSIONED"
    } else {
      headers["Exponent-SDK-Version"] = Constants.SDK_VERSION
    }
    return headers
  }

  private fun getForwardedHeaders(url: Uri): Map<String, String> {
    val authority = url.encodedAuthority ?: return emptyMap()
    val scheme = url.scheme ?: return emptyMap()
    return mutableMapOf(
      "Forwarded" to "host=\"$authority\";proto=$scheme",
      "X-Forwarded-Host" to authority,
      "X-Forwarded-Proto" to scheme
    )
  }

  private val clientEnvironment: String
    get() = if (EmulatorUtilities.isRunningOnEmulator()) {
      "EXPO_SIMULATOR"
    } else {
      "EXPO_DEVICE"
    }

  private fun isValidSdkVersion(sdkVersion: String?): Boolean {
    if (sdkVersion == null) {
      return false
    }
    if (RNObject.UNVERSIONED == sdkVersion) {
      return true
    }
    if (Constants.SDK_VERSION == sdkVersion) {
      return true
    }
    return false
  }

  private fun formatExceptionForIncompatibleSdk(sdkVersion: String?): ManifestException {
    val errorJson = JSONObject()
    try {
      errorJson.put("message", "Invalid SDK version")
      if (sdkVersion == null) {
        errorJson.put("errorCode", "NO_SDK_VERSION_SPECIFIED")
      } else if (ABIVersion.toNumber(sdkVersion) > ABIVersion.toNumber(Constants.SDK_VERSION)) {
        errorJson.put("errorCode", "EXPERIENCE_SDK_VERSION_TOO_NEW")
      } else {
        errorJson.put("errorCode", "EXPERIENCE_SDK_VERSION_OUTDATED")
        errorJson.put(
          "metadata",
          JSONObject().put(
            "availableSDKVersions",
            JSONArray().put(sdkVersion)
          )
        )
      }
    } catch (e: Exception) {
      Log.e(TAG, "Failed to format error message for incompatible SDK version", e)
    }
    return ManifestException(Exception("Incompatible SDK version"), manifestUrl, errorJson)
  }

  @Throws(JSONException::class, ManifestException::class)
  internal fun processManifestJson(manifestJson: JSONObject, anonymousScopeKeyChallenge: String?): JSONObject {
    val manifest = Manifest.fromManifestJson(manifestJson)
    val scopeKey = manifest.getScopeKey()
    if (!isScopeKeySafeAsPath(scopeKey)) {
      throw ManifestException(
        null,
        manifestUrl,
        JSONObject().apply {
          put("errorCode", "EXPERIENCE_SCOPE_KEY_NOT_VALID")
          put(
            "message",
            "Expo Go could not open this project because its scope key \"$scopeKey\" is empty, \".\" or \"..\". " +
              "Expo Go uses the scope key as a folder name, so this key could point outside the project's own folder. " +
              "Use a scope key of the form \"@owner/slug\"."
          )
        }
      )
    }

    if (AnonymousScopeKey.isClaimed(manifest) && !AnonymousScopeKey.isProven(manifestJson, anonymousScopeKeyChallenge)) {
      throw ManifestException(
        null,
        manifestUrl,
        JSONObject().apply {
          put("errorCode", "EXPERIENCE_SCOPE_KEY_SIGNATURE_NOT_VALID")
          put(
            "message",
            "Expo Go could not open this project because the signature of its scope key \"${TextUtils.htmlEncode(scopeKey)}\" is missing or not valid. " +
              "Expo Go gives a project without an owner its own storage only when the development server signs the manifest for this request. " +
              "Restart the development server with the latest version of Expo CLI, and open the project from the URL that it shows."
          )
        }
      )
    }

    // if the manifest is scoped to a random anonymous scope key, or the dev server proved its anonymous scope key
    // above, automatically verify it
    if (ExponentManifest.isAnonymousExperience(manifest) || AnonymousScopeKey.isClaimed(manifest)) {
      manifestJson.put(ExponentManifest.MANIFEST_IS_VERIFIED_KEY, true)
    }

    // otherwise set verified to false
    if (!manifestJson.has(ExponentManifest.MANIFEST_IS_VERIFIED_KEY)) {
      manifestJson.put(ExponentManifest.MANIFEST_IS_VERIFIED_KEY, false)
    }

    return manifestJson
  }

  companion object {
    private val TAG = ExpoUpdatesAppLoader::class.java.simpleName
    const val UPDATES_EVENT_NAME = "Expo.nativeUpdatesEvent"

    // `ScopedContext` uses the URL-encoded scope key as a folder name. URL encoding changes "/" but keeps ".",
    // so only these keys point outside the project's own folder.
    private fun isScopeKeySafeAsPath(scopeKey: String): Boolean = scopeKey !in setOf("", ".", "..")
  }

  init {
    NativeModuleDepsProvider.instance.inject(ExpoUpdatesAppLoader::class.java, this)
  }
}
