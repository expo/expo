package expo.modules.medialibrary.next.objects.wrappers

import android.os.Environment

@JvmInline
value class RelativePath(val value: String) {
  init {
    require(isValid(value)) { "Invalid relative path: $value" }
  }

  // Warning
  // In the MediaStore.MediaColumns.RELATIVE_PATH documentation it is stated that
  // you should not attempt to construct a raw filesystem path using data from the database.
  // However a RelativePath for a legacy Asset is constructed from a raw filesystem path, therefore
  // constructing a raw filesystem path from a RelativePath for a legacy Asset is safe.
  fun toFilePath(): String {
    return "${Environment.getExternalStorageDirectory().absolutePath}/$value/"
  }

  companion object {
    // Copies the checks from FileUtils.sanitizeDisplayName in MediaProvider.
    // MediaStore renames a segment that fails them.
    private const val MAX_SEGMENT_BYTES = 255

    private fun isValidFatFilenameChar(char: Char): Boolean = when (char) {
      in '\u0000'..'\u001F', '"', '*', '/', ':', '<', '>', '?', '\\', '|', '\u007F' -> false
      else -> true
    }

    private fun isValidSegment(segment: String): Boolean = when {
      segment.isEmpty() -> false
      segment.startsWith(".") -> false
      segment.toByteArray(Charsets.UTF_8).size > MAX_SEGMENT_BYTES -> false
      else -> segment.all(::isValidFatFilenameChar)
    }

    internal fun isValid(value: String): Boolean {
      if (!value.endsWith("/")) {
        return false
      }
      return value.dropLast(1).split("/").all(::isValidSegment)
    }

    fun create(mimeType: MimeType, albumName: String? = null): RelativePath {
      if (albumName != null) {
        val rootDirectory = mimeType.albumRootDirectory()
        return RelativePath("$rootDirectory/$albumName/")
      }
      val rootDirectory = mimeType.assetRootDirectory()
      return RelativePath("$rootDirectory/")
    }
  }
}
