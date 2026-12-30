// Copyright 2015-present 650 Industries. All rights reserved.
package host.exp.exponent.kernel

import android.net.Uri
import expo.modules.jsonutils.require
import expo.modules.manifests.core.Manifest
import host.exp.exponent.Constants
import host.exp.exponent.ExponentManifest
import okhttp3.Request
import org.json.JSONObject
import java.net.URI

object ExponentUrls {
  private val HTTPS_HOSTS = setOf(
    "exp.host",
    "exponentjs.com",
    "u.expo.dev",
    "staging-u.expo.dev"
  )

  // Characters to leave as they are: the reserved ones java.net.URI accepts in a path, and "%" so an
  // encoded path isn't encoded twice.
  private const val URL_CHARACTERS = "/:?#@!$&'()*+,;=%"

  private fun isHttpsHost(host: String?): Boolean {
    return HTTPS_HOSTS.contains(host)
  }

  @JvmStatic fun toHttp(rawUrl: String): String {
    if (rawUrl.startsWith("http")) {
      return rawUrl
    }
    val uri = Uri.parse(rawUrl)
    val useHttps = isHttpsHost(uri.host) || rawUrl.startsWith("exps")
    return uri.buildUpon().scheme(
      if (useHttps) {
        "https"
      } else {
        "http"
      }
    ).build().toString()
  }

  /**
   * The `exp(s)://` form of a project URL: `http` -> `exp`, `https` -> `exps`, default port dropped. Same
   * normalization as `EXKernelLinkingManager` on iOS, so a `__expo_url` target shares its task with a scanned
   * `exp://` URL. Opaque URLs are returned as-is.
   */
  @JvmStatic fun toExp(rawUrl: String): String {
    val uri = try {
      URI(rawUrl)
    } catch (e: Exception) {
      return rawUrl
    }
    val authority = uri.rawAuthority ?: return rawUrl
    val secure = uri.scheme == "https" || uri.scheme == "exps"
    val scheme = if (secure) {
      "exps"
    } else {
      "exp"
    }
    val defaultPort = if (secure) {
      ":443"
    } else {
      ":80"
    }
    return "$scheme://${authority.removeSuffix(defaultPort)}" + rawUrl.removePrefix("${uri.scheme}://$authority")
  }

  @JvmStatic fun isHomeUrl(rawUrl: String): Boolean {
    val scheme = rawUrl.substringBefore(':', missingDelimiterValue = "").lowercase()
    if (scheme != "exp" && scheme != "exps") {
      return false
    }
    val host = rawUrl.substringAfter(':').removePrefix("//").takeWhile { it !in "/?#" }
    return host.isEmpty()
  }

  @JvmStatic fun resolveManifestUrl(rawUrl: String, manifestUrl: String): String {
    val baseUrl = ExponentManifest.httpManifestUrl(manifestUrl).toString()
    return try {
      URI(baseUrl).withRootPath().resolve(rawUrl).toString()
    } catch (e: IllegalArgumentException) {
      // Asset paths come from the app config unencoded, so they can hold a space.
      runCatching { URI(baseUrl).withRootPath().resolve(Uri.encode(rawUrl, URL_CHARACTERS)).toString() }.getOrDefault(rawUrl)
    } catch (e: Exception) {
      rawUrl
    }
  }

  /**
   * The manifest JSON with `extra.expoClient.iconUrl` resolved against the URL the manifest was served
   * from. Development servers send it relative to that URL, like the bundle URL. Returns a copy when it
   * changes, so [manifestJson] isn't modified.
   */
  @JvmStatic fun resolveManifestIconUrl(manifestJson: JSONObject, manifestUrl: String): JSONObject {
    val iconUrl = manifestJson.optJSONObject("extra")?.optJSONObject("expoClient")?.opt("iconUrl") as? String
    if (iconUrl.isNullOrEmpty()) {
      return manifestJson
    }
    val resolvedUrl = resolveManifestUrl(iconUrl, manifestUrl)
    if (resolvedUrl == iconUrl) {
      return manifestJson
    }
    return JSONObject(manifestJson.toString()).apply {
      getJSONObject("extra").getJSONObject("expoClient").put("iconUrl", resolvedUrl)
    }
  }

  /**
   * Works around Android's [URI.resolve] dropping the separator between the authority and a
   * path-relative reference when the base path is empty, which splices the reference's first
   * segment onto the port. A manifest URL without a path reaches this in the normal case, since
   * building the HTTP manifest URL normalizes a missing path to an empty one.
   */
  private fun URI.withRootPath(): URI {
    if (rawAuthority == null || !rawPath.isNullOrEmpty()) {
      return this
    }
    // A base query or fragment is dropped during resolution anyway, so it doesn't need carrying.
    return URI("$scheme://$rawAuthority/")
  }

  /**
   * The HTTP(S) URL the JS bundle is loaded from, resolved against the URL the manifest was served
   * from.
   *
   * This is the address the device actually reached, so it's what other development server requests
   * must be built from. It's preferred over the manifest's `debuggerHost`, which holds the address
   * the development server believes it has, and which is unreachable whenever the server is reached
   * through something it can't observe, such as a proxy or a tunnel.
   */
  @JvmStatic fun bundleUrlFromManifest(manifest: Manifest, manifestUrl: String): String {
    return toHttp(resolveManifestUrl(manifest.getBundleURL(), manifestUrl))
  }

  @JvmStatic fun addExponentHeadersToUrl(urlString: String): Request.Builder {
    // TODO: set user agent
    val builder = Request.Builder()
      .url(urlString)
      .header("Exponent-SDK-Version", Constants.SDK_VERSION)
      .header("Exponent-Platform", "android")
    val versionName = ExpoViewKernel.instance.versionName
    if (versionName != null) {
      builder.header("Exponent-Version", versionName)
    }
    return builder
  }

  fun Request.Builder.addHeadersFromJSONObject(headers: JSONObject?): Request.Builder {
    if (headers == null) {
      return this
    }

    headers.keys().asSequence().forEach { key ->
      header(key, headers.require<Any>(key).toString())
    }
    return this
  }
}
