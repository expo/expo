package expo.modules.filesystem.unifiedfile

import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import androidx.core.net.toUri
import expo.modules.filesystem.directChildOrNull
import expo.modules.filesystem.fsops.CopyMoveStrategy
import expo.modules.kotlin.AppContext
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.URI
import java.nio.file.Files
import java.nio.file.attribute.BasicFileAttributes
import kotlin.io.path.Path
import kotlin.io.path.readAttributes
import kotlin.time.Duration.Companion.milliseconds

class JavaFile(override val uri: Uri) : UnifiedFileInterface, File(URI.create(uri.toString())) {
  override val parentFile: UnifiedFileInterface?
    get() = super<File>.parentFile?.toUri()?.let { JavaFile(it) }

  override fun createFile(mimeType: String, displayName: String): UnifiedFileInterface? {
    val childFile = directChildOrNull(displayName) ?: return null
    childFile.createNewFile()
    return JavaFile(childFile.toUri())
  }

  override fun createDirectory(displayName: String): UnifiedFileInterface? {
    val childFile = directChildOrNull(displayName) ?: return null
    childFile.mkdir()
    return JavaFile(childFile.toUri())
  }

  override fun deleteRecursively(): Boolean = deleteWithoutFollowingSymlinks(this)

  override fun getContentUri(appContext: AppContext): Uri {
    return FileProvider.getUriForFile(
      appContext.throwingActivity.application,
      "${appContext.throwingActivity.application.packageName}.FileSystemFileProvider",
      this
    )
  }

  override fun listFilesAsUnified(): List<UnifiedFileInterface> =
    super<File>.listFiles()?.map { JavaFile(it.toUri()) } ?: emptyList()

  override val type: String? get() {
    return MimeTypeMap.getFileExtensionFromUrl(path)
      ?.run { MimeTypeMap.getSingleton().getMimeTypeFromExtension(lowercase()) }
  }

  override val fileName: String?
    get() = super<File>.name

  override val creationTime: Long? get() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val attributes = Path(path).readAttributes<BasicFileAttributes>()
      return attributes.creationTime().toMillis().milliseconds.inWholeMilliseconds
    } else {
      return null
    }
  }

  override fun outputStream(append: Boolean): OutputStream {
    return FileOutputStream(this, append)
  }

  override fun inputStream(): InputStream {
    return FileInputStream(this)
  }

  override fun openFileDescriptor(mode: String): ParcelFileDescriptor? = runCatching {
    val pfdMode = when (mode) {
      "r" -> ParcelFileDescriptor.MODE_READ_ONLY
      "w" ->
        ParcelFileDescriptor.MODE_WRITE_ONLY or
          ParcelFileDescriptor.MODE_CREATE or
          ParcelFileDescriptor.MODE_TRUNCATE
      else -> return null
    }
    ParcelFileDescriptor.open(this, pfdMode)
  }.getOrNull()

  override fun walkTopDown(): Sequence<JavaFile> {
    return walk(direction = FileWalkDirection.TOP_DOWN).map { JavaFile(it.toUri()) }
  }

  override val copyMoveStrategy: CopyMoveStrategy = CopyMoveStrategy.LocalFile(this)
}

// Deletes a symlink itself instead of the contents of its target.
private fun deleteWithoutFollowingSymlinks(file: File): Boolean {
  if (file.isDirectory && !file.isSymlink()) {
    file.listFiles()?.forEach { deleteWithoutFollowingSymlinks(it) }
  }
  return file.delete()
}

// `java.nio.file.Files.isSymbolicLink` needs API 26. Older versions compare canonical paths instead.
// The parent is resolved first, so only a link in the last path segment counts.
private fun File.isSymlink(): Boolean {
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
    return Files.isSymbolicLink(toPath())
  }
  val canonicalParent = absoluteFile.parentFile?.canonicalFile ?: return false
  val candidate = File(canonicalParent, name)
  return candidate.canonicalPath != candidate.path
}
