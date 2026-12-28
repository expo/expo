package versioned.host.exp.exponent.modules.universal

import host.exp.exponent.kernel.KernelConstants
import host.exp.exponent.kernel.KernelProvider
import versioned.host.exp.exponent.modules.api.webview.ScopedWebViewFileAccessPolicy
import java.io.File

internal fun getUpdateAssets(experienceProperties: Map<String, Any?>): List<File> {
  val manifestUrl = experienceProperties[KernelConstants.MANIFEST_URL_KEY] as? String ?: return emptyList()
  val localAssetFiles = runCatching {
    KernelProvider.instance.getAppLoaderForManifestUrl(manifestUrl)?.launcher?.localAssetFiles
  }.getOrNull()
  return ScopedWebViewFileAccessPolicy.filesFromLocalAssetMap(localAssetFiles)
}
