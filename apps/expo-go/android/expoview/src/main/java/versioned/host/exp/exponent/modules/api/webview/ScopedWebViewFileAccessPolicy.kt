// Copyright 2026-present 650 Industries. All rights reserved.
package versioned.host.exp.exponent.modules.api.webview

import android.net.Uri
import host.exp.exponent.kernel.ExperienceKey
import host.exp.exponent.utils.ScopedContext
import java.io.File
import java.io.IOException

class ScopedWebViewFileAccessPolicy(
  allowedDirectories: List<File>,
  allowedFiles: Collection<File> = emptyList(),
  private val blockedContentAuthorityPrefix: String? = null
) {
  constructor(
    scopedContext: ScopedContext,
    experienceKey: ExperienceKey,
    allowedFiles: Collection<File> = emptyList()
  ) : this(
    listOfNotNull(
      scopedContext.filesDir,
      scopedContext.cacheDir,
      scopedContext.noBackupFilesDir,
      scopedContext.context.getExternalFilesDir(null)?.let {
        File(it, "ExperienceData/${experienceKey.getUrlEncodedScopeKey()}")
      }
    ),
    allowedFiles,
    scopedContext.context.packageName.takeIf { it.isNotEmpty() }
  )

  private val canonicalAllowedDirectories: List<String> = allowedDirectories.mapNotNull { dir ->
    try {
      dir.canonicalPath
    } catch (_: IOException) {
      null
    }
  }

  private val canonicalAllowedFiles: Set<String> = allowedFiles.mapNotNullTo(mutableSetOf()) { file ->
    try {
      file.canonicalPath
    } catch (_: IOException) {
      null
    }
  }

  fun isUrlAllowed(url: String?): Boolean {
    if (url.isNullOrBlank()) {
      return true
    }
    val trimmedUrl = url.trim()
    val uri = try {
      Uri.parse(trimmedUrl)
    } catch (_: Exception) {
      return false
    }
    val scheme = uri.scheme
    if ("content".equals(scheme, ignoreCase = true)) {
      val blockedPrefix = blockedContentAuthorityPrefix?.lowercase()
      val authority = uri.authority?.lowercase()
      if (!blockedPrefix.isNullOrEmpty() && !authority.isNullOrEmpty()) {
        if (authority == blockedPrefix || authority.startsWith("$blockedPrefix.")) {
          return false
        }
      }
      return true
    }
    if (scheme == null || !scheme.equals("file", ignoreCase = true)) {
      return true
    }
    val host = uri.host
    if (!host.isNullOrEmpty() && !host.equals("localhost", ignoreCase = true)) {
      return false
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
    if (canonicalPath in canonicalAllowedFiles) {
      return true
    }
    return canonicalAllowedDirectories.any { dir ->
      val prefix = if (dir.endsWith("/")) dir else "$dir/"
      canonicalPath == dir || canonicalPath.startsWith(prefix)
    }
  }

  companion object {
    fun filesFromLocalAssetMap(localAssetFiles: Map<*, String>?): List<File> {
      if (localAssetFiles.isNullOrEmpty()) {
        return emptyList()
      }
      return localAssetFiles.values.mapNotNull { value ->
        val trimmed = value.trim()
        if (trimmed.isEmpty()) {
          return@mapNotNull null
        }
        val parsed = try {
          Uri.parse(trimmed)
        } catch (_: Exception) {
          null
        }
        when {
          parsed != null && "file".equals(parsed.scheme, ignoreCase = true) -> {
            parsed.path?.takeIf { it.isNotEmpty() }?.let { File(it) }
          }
          parsed != null && parsed.scheme != null -> {
            null
          }
          trimmed.startsWith("/") -> File(trimmed)
          else -> null
        }
      }
    }
  }
}
