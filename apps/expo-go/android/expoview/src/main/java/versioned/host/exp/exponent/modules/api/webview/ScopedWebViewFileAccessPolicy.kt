// Copyright 2026-present 650 Industries. All rights reserved.
package versioned.host.exp.exponent.modules.api.webview

import android.net.Uri
import host.exp.exponent.kernel.ExperienceKey
import host.exp.exponent.utils.ScopedContext
import java.io.File
import java.io.IOException

class ScopedWebViewFileAccessPolicy(allowedDirectories: List<File>) {
  constructor(
    scopedContext: ScopedContext,
    experienceKey: ExperienceKey
  ) : this(
    listOfNotNull(
      scopedContext.filesDir,
      scopedContext.cacheDir,
      scopedContext.noBackupFilesDir,
      scopedContext.context.getExternalFilesDir(null)?.let {
        File(it, "ExperienceData/${experienceKey.getUrlEncodedScopeKey()}")
      }
    )
  )

  private val canonicalAllowedDirectories: List<String> = allowedDirectories.mapNotNull { dir ->
    try {
      dir.canonicalPath
    } catch (_: IOException) {
      null
    }
  }

  fun isUrlAllowed(url: String?): Boolean {
    if (url.isNullOrBlank()) {
      return true
    }
    val uri = try {
      Uri.parse(url)
    } catch (_: Exception) {
      return false
    }
    val scheme = uri.scheme
    if (scheme == null || !scheme.equals("file", ignoreCase = true)) {
      return true
    }
    val path = uri.path
    if (path.isNullOrEmpty()) {
      return false
    }
    if (path == "/android_asset" || path.startsWith("/android_asset/") || path == "/android_res" || path.startsWith("/android_res/")) {
      return path.split('/').none { it == ".." }
    }
    val canonicalPath = try {
      File(path).canonicalPath
    } catch (_: IOException) {
      return false
    }
    return canonicalAllowedDirectories.any { dir ->
      val prefix = if (dir.endsWith("/")) dir else "$dir/"
      canonicalPath == dir || canonicalPath.startsWith(prefix)
    }
  }
}
