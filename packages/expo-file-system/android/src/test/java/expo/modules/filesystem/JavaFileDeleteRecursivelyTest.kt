package expo.modules.filesystem

import android.net.Uri
import android.os.Build
import expo.modules.filesystem.unifiedfile.JavaFile
import java.nio.file.Files
import java.nio.file.LinkOption
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.N_MR1, Build.VERSION_CODES.R])
class JavaFileDeleteRecursivelyTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  // Deleting a directory must not reach files outside of it through a symlink.
  @Test
  fun deleteRecursivelyRemovesSymlinkToDirectoryWithoutDeletingTargetContents() {
    val outside = temporaryFolder.newFolder("outside")
    val outsideFile = outside.resolve("keep.txt").apply { writeText("keep") }
    val directory = temporaryFolder.newFolder("directory")
    directory.resolve("own.txt").writeText("own")
    val link = directory.toPath().resolve("link")
    Files.createSymbolicLink(link, outside.toPath())

    assertTrue(JavaFile(Uri.fromFile(directory)).deleteRecursively())

    assertTrue(outsideFile.exists())
    assertFalse(Files.exists(link, LinkOption.NOFOLLOW_LINKS))
    assertFalse(directory.exists())
  }

  // Deleting a path that is itself a symlink removes only the link.
  @Test
  fun deleteRecursivelyOnSymlinkRemovesOnlyTheLink() {
    val outside = temporaryFolder.newFolder("outside")
    val outsideFile = outside.resolve("keep.txt").apply { writeText("keep") }
    val link = temporaryFolder.root.toPath().resolve("link")
    Files.createSymbolicLink(link, outside.toPath())

    assertTrue(JavaFile(Uri.fromFile(link.toFile())).deleteRecursively())

    assertTrue(outsideFile.exists())
    assertFalse(Files.exists(link, LinkOption.NOFOLLOW_LINKS))
  }
}
