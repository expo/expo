package expo.modules.filesystem

import android.provider.DocumentsContract
import androidx.documentfile.provider.DocumentFile
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.filesystem.unifiedfile.SAFDocumentFile
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

class SAFDocumentFileTest {
  private val context = InstrumentationRegistry.getInstrumentation().targetContext
  private lateinit var file: SAFDocumentFile

  @Before
  fun setUp() {
    val rootUri = DocumentsContract.buildTreeDocumentUri(
      TestStorageProvider.AUTHORITY,
      TestStorageProvider.ROOT_DOC_ID
    )
    val root = DocumentFile.fromTreeUri(context, rootUri)!!.apply {
      listFiles().forEach { it.delete() }
    }
    file = SAFDocumentFile(context, root.createFile("text/plain", "file.txt")!!.uri)
  }

  private fun write(text: String, append: Boolean = false) =
    file.outputStream(append).use { it.write(text.toByteArray()) }

  private fun read() = file.inputStream().use { it.readBytes().decodeToString() }

  // A write replaces the file, as it does for a local file. The "w" mode alone keeps the bytes
  // after the new content since Android 10.
  @Test
  fun writeReplacesLongerContent() {
    write("a much longer original content")

    write("short")

    assertEquals("short", read())
  }

  @Test
  fun appendKeepsTheContent() {
    write("first")

    write(" second", append = true)

    assertEquals("first second", read())
  }
}
