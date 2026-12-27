// Copyright 2015-present 650 Industries. All rights reserved.

package expo.modules.sqlite

import expo.modules.kotlin.services.FilePermissionService.Permission
import java.io.File
import java.io.IOException

internal class DatabasePathPolicy(
  appDataDirectory: String,
  private val getPermissions: (path: String) -> Set<Permission>
) {
  val isScoped: Boolean = Permission.READ !in getPermissions(appDataDirectory)

  fun canRead(file: File): Boolean = isAllowed(file, Permission.READ)

  fun canWrite(file: File): Boolean = isAllowed(file, Permission.WRITE)

  fun canOpen(file: File): Boolean = if (file.exists()) {
    canRead(file) && (canWrite(file) || !file.canWrite())
  } else {
    canWrite(file)
  }

  // SQLite reports no file name when the SQL does not have it as a string literal.
  fun canAttach(fileName: String?): Boolean = when (fileName) {
    null -> !isScoped
    "", MEMORY_DB_NAME -> true
    else -> canOpen(File(fileName))
  }

  fun resolveDatabaseFile(databasePath: String, decodedPath: String?, useLegacyFile: Boolean = true): File {
    if (!databasePath.startsWith("/")) {
      return File(decodedPath ?: throw IOException("Couldn't parse Uri - $databasePath"))
    }
    val file = File(databasePath)
    // Earlier releases percent-decoded plain paths too.
    val legacyFile = decodedPath?.let { File(it) } ?: return file
    return if (useLegacyFile && !file.exists() && legacyFile.isFile && canRead(legacyFile)) {
      legacyFile
    } else {
      file
    }
  }

  private fun isAllowed(file: File, permission: Permission): Boolean =
    !isScoped || permission in getPermissions(file.path)
}
