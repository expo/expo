package expo.modules.filesystem

import android.net.Uri
import android.system.Os
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.filesystem.unifiedfile.JavaFile
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Runs the symlink check of `JavaFile.deleteRecursively` on a device, where the app directories
 * may sit behind a symlink such as `/data/user/0`.
 */
class JavaFileDeleteRecursivelyTest {
  private val context = InstrumentationRegistry.getInstrumentation().targetContext
  private val testDir = File(context.cacheDir, "delete_test_${System.currentTimeMillis()}").apply { mkdirs() }

  @After
  fun tearDown() {
    testDir.deleteRecursively()
  }

  // A real directory must not be taken for a symlink, or a non-empty directory cannot be deleted.
  @Test
  fun deleteRecursivelyDeletesNestedDirectories() {
    val directory = File(testDir, "directory")
    File(directory, "nested/deeper").mkdirs()
    File(directory, "nested/deeper/file.txt").writeText("content")

    assertTrue(JavaFile(Uri.fromFile(directory)).deleteRecursively())

    assertFalse(directory.exists())
  }

  // Deleting a directory must not reach files outside of it through a symlink.
  @Test
  fun deleteRecursivelyRemovesSymlinkWithoutDeletingTargetContents() {
    val outside = File(testDir, "outside").apply { mkdirs() }
    val outsideFile = File(outside, "keep.txt").apply { writeText("keep") }
    val directory = File(testDir, "directory").apply { mkdirs() }
    val link = File(directory, "link")
    Os.symlink(outside.path, link.path)

    assertTrue(JavaFile(Uri.fromFile(directory)).deleteRecursively())

    assertTrue(outsideFile.exists())
    assertFalse(directory.exists())
  }
}
