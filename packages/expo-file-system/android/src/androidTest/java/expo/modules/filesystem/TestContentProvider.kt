package expo.modules.filesystem

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File

/**
 * Plain (non-SAF) content provider that serves files from the cache directory.
 * It passes the mode to the file as it is, so "w" keeps the old bytes and "wt" truncates.
 */
class TestContentProvider : ContentProvider() {
  companion object {
    const val AUTHORITY = "expo.modules.filesystem.test.content"

    fun backingFile(dir: File, uri: Uri) = File(dir, "test_content_${uri.lastPathSegment}")
  }

  override fun onCreate(): Boolean = true

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor =
    ParcelFileDescriptor.open(
      backingFile(context!!.cacheDir, uri),
      ParcelFileDescriptor.parseMode(mode)
    )

  override fun getType(uri: Uri): String = "text/plain"

  override fun query(
    uri: Uri,
    projection: Array<out String>?,
    selection: String?,
    selectionArgs: Array<out String>?,
    sortOrder: String?
  ): Cursor? = null

  override fun insert(uri: Uri, values: ContentValues?): Uri? = null

  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

  override fun update(
    uri: Uri,
    values: ContentValues?,
    selection: String?,
    selectionArgs: Array<out String>?
  ): Int = 0
}
