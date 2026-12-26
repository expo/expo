package expo.modules.filesystem

import android.net.Uri
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.filesystem.unifiedfile.ContentProviderFile
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

class ContentProviderFileTest {
  private val context = InstrumentationRegistry.getInstrumentation().targetContext
  private val uri = Uri.parse("content://${TestContentProvider.AUTHORITY}/file.txt")
  private val file = ContentProviderFile(context, uri)

  @Before
  fun setUp() {
    TestContentProvider.backingFile(context.cacheDir, uri).delete()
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
