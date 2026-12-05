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
    // MediaStore accepts any folder name, but replaces characters that aren't valid
    // on FAT filesystems with "_". Reject those, empty and "."/".." segments.
    private val segmentPattern = Regex("""[^\\/:*?"<>|\x00-\x1F]+""")

    internal fun isValid(value: String): Boolean {
      if (!value.endsWith("/")) {
        return false
      }
      return value.dropLast(1).split("/").all { segment ->
        segment.matches(segmentPattern) && segment != "." && segment != ".."
      }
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
