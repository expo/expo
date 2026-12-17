package expo.modules.filesystem

import android.net.Uri
import android.os.Build
import com.facebook.react.bridge.BridgeReactContext
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.services.FilePermissionService
import expo.modules.kotlin.services.Service
import java.io.File
import java.lang.ref.WeakReference
import java.nio.file.Files
import java.util.EnumSet
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.R])
class FileSystemFileTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  @Test
  fun createRejectsContentUriBeforeResolvingFileType() {
    val file = FileSystemFile(Uri.parse("content://com.android.externalstorage.documents/tree/primary%3ADownload"))

    val exception = assertThrows(UnableToCreateException::class.java) {
      file.create()
    }

    assertTrue(
      exception.message?.contains("File.create") == true &&
        exception.message?.contains("Directory.createFile") == true
    )
  }

  // `createNewFile()` throws an `IOException` for a missing parent. It must reach JS as
  // `ERR_UNABLE_TO_CREATE`, the same code that iOS uses, and not as `ERR_UNEXPECTED`.
  @Test
  fun createInMissingDirectoryThrowsUnableToCreate() {
    val target = File(temporaryFolder.root, "missingDirectory/file.txt")
    val file = FileSystemFile(Uri.fromFile(target))
      .withAppContext(permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java)))

    val exception = assertThrows(UnableToCreateException::class.java) {
      file.create()
    }
    assertEquals("ERR_UNABLE_TO_CREATE", exception.code)
    assertFalse(target.exists())
  }

  @Test
  fun directoryCreateFileInMissingDirectoryThrowsUnableToCreate() {
    val missingDirectory = File(temporaryFolder.root, "missingDirectory")
    val directory = FileSystemDirectory(Uri.fromFile(missingDirectory))
      .withAppContext(permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java)))

    val exception = assertThrows(UnableToCreateException::class.java) {
      directory.createFile(null, "file.txt")
    }
    assertEquals("ERR_UNABLE_TO_CREATE", exception.code)
    assertFalse(File(missingDirectory, "file.txt").exists())
  }

  @Test
  fun directoryCreateDirectoryInMissingDirectoryThrowsUnableToCreate() {
    val missingDirectory = File(temporaryFolder.root, "missingDirectory")
    val directory = FileSystemDirectory(Uri.fromFile(missingDirectory))
      .withAppContext(permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java)))

    val exception = assertThrows(UnableToCreateException::class.java) {
      directory.createDirectory("child")
    }
    assertEquals("ERR_UNABLE_TO_CREATE", exception.code)
    assertFalse(File(missingDirectory, "child").exists())
  }

  @Test
  fun directoryCreateDirectoryOverAnExistingFileThrowsUnableToCreate() {
    // `mkdir()` fails and nothing is created, so it must throw like iOS does.
    val parent = temporaryFolder.newFolder("parent")
    val existingFile = File(parent, "child").apply { createNewFile() }
    val directory = FileSystemDirectory(Uri.fromFile(parent))
      .withAppContext(permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java)))

    val exception = assertThrows(UnableToCreateException::class.java) {
      directory.createDirectory("child")
    }
    assertEquals("ERR_UNABLE_TO_CREATE", exception.code)
    assertTrue(existingFile.isFile)
  }

  @Test
  fun directoryCreateDirectoryKeepsReturningAnExistingChildDirectory() {
    // Only the missing-parent case throws. What an existing child should do is a separate decision.
    val parent = temporaryFolder.newFolder("parent")
    File(parent, "child").mkdir()
    val directory = FileSystemDirectory(Uri.fromFile(parent))
      .withAppContext(permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java)))

    val child = directory.createDirectory("child")

    assertEquals(File(parent, "child").path, child.uri.path?.trimEnd('/'))
  }

  @Test
  fun fileModeRequiredPermissionsMatchHandleAccess() {
    assertEquals(listOf(FilePermissionService.Permission.READ), FileMode.READ.requiredPermissions())
    assertEquals(listOf(FilePermissionService.Permission.WRITE), FileMode.WRITE.requiredPermissions())
    assertEquals(listOf(FilePermissionService.Permission.WRITE), FileMode.APPEND.requiredPermissions())
    assertEquals(listOf(FilePermissionService.Permission.WRITE), FileMode.TRUNCATE.requiredPermissions())
    assertEquals(
      listOf(FilePermissionService.Permission.READ, FilePermissionService.Permission.WRITE),
      FileMode.READ_WRITE.requiredPermissions()
    )
  }

  @Test
  fun openHandleRequiresPermissionsMatchingFileModeBeforeOpeningFile() {
    val source = temporaryFolder.newFile("read-write.txt").apply {
      writeText("content")
    }
    val file = FileSystemFile(Uri.fromFile(source))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.READ)))

    assertThrows(InvalidPermissionException::class.java) {
      file.openHandle(FileMode.READ_WRITE)
    }
  }

  @Test
  fun openHandleRejectsReadWriteForSAFContentUriBeforeOpeningProvider() {
    val file = FileSystemFile(Uri.parse("content://com.android.externalstorage.documents/tree/primary%3ADownload"))
      .withAppContext(permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java)))

    val exception = assertThrows(UnsupportedContentUriReadWriteException::class.java) {
      file.openHandle(FileMode.READ_WRITE)
    }

    assertTrue(exception.message?.contains("READ_WRITE mode is not supported for content:// URIs") == true)
  }

  @Test
  fun openHandleRejectsReadWriteForGenericContentUriBeforeOpeningProvider() {
    val file = FileSystemFile(Uri.parse("content://expo-file-system-test-provider/file.txt"))
      .withAppContext(permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java)))

    val exception = assertThrows(UnsupportedContentUriReadWriteException::class.java) {
      file.openHandle(FileMode.READ_WRITE)
    }

    assertTrue(exception.message?.contains("READ_WRITE mode is not supported for content:// URIs") == true)
  }

  @Test
  fun deleteRequiresWritePermissionBeforeDeletingFile() {
    val source = temporaryFolder.newFile("delete-target.txt")
    val file = FileSystemFile(Uri.fromFile(source))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.READ)))

    assertThrows(InvalidPermissionException::class.java) {
      file.delete()
    }

    assertTrue(source.exists())
  }

  @Test
  fun digestRejectsUnsupportedAlgorithmWithCodedException() {
    val source = temporaryFolder.newFile("digest.txt")
    val file = FileSystemFile(Uri.fromFile(source))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.READ)))

    val exception = assertThrows(UnsupportedDigestAlgorithmException::class.java) {
      file.digest("unsupported")
    }

    assertTrue(exception.message?.contains("Unsupported digest algorithm: 'unsupported'") == true)
  }

  @Test
  fun createFileRejectsChildNameThatEscapesParentDirectory() {
    val parent = temporaryFolder.newFolder("parent")
    val escaped = File(parent.parentFile, "escaped.txt")
    val directory = FileSystemDirectory(Uri.fromFile(parent))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.WRITE)))

    assertThrows(UnableToCreateException::class.java) {
      directory.createFile("text/plain", "../escaped.txt")
    }

    assertFalse(escaped.exists())
  }

  @Test
  fun createFileRejectsSingleSegmentSymlinkThatEscapesParentDirectory() {
    val parent = temporaryFolder.newFolder("parent-with-file-link")
    val escaped = temporaryFolder.newFile("linked-outside.txt")
    createSymbolicLink(File(parent, "linked-file"), escaped)
    val directory = FileSystemDirectory(Uri.fromFile(parent))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.WRITE)))

    assertThrows(UnableToCreateException::class.java) {
      directory.createFile("text/plain", "linked-file")
    }
  }

  @Test
  fun createDirectoryRejectsChildNameThatEscapesParentDirectory() {
    val parent = temporaryFolder.newFolder("parent-dir")
    val escaped = File(parent.parentFile, "escaped-dir")
    val directory = FileSystemDirectory(Uri.fromFile(parent))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.WRITE)))

    assertThrows(UnableToCreateException::class.java) {
      directory.createDirectory("../escaped-dir")
    }

    assertFalse(escaped.exists())
  }

  @Test
  fun createDirectoryRejectsSingleSegmentSymlinkThatEscapesParentDirectory() {
    val parent = temporaryFolder.newFolder("parent-with-dir-link")
    val escaped = temporaryFolder.newFolder("linked-outside-dir")
    createSymbolicLink(File(parent, "linked-dir"), escaped)
    val directory = FileSystemDirectory(Uri.fromFile(parent))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.WRITE)))

    assertThrows(UnableToCreateException::class.java) {
      directory.createDirectory("linked-dir")
    }
  }

  @Test
  fun renameRejectsChildNameThatEscapesParentDirectory() {
    val parent = temporaryFolder.newFolder("rename-parent")
    val source = File(parent, "source.txt").apply {
      writeText("content")
    }
    val escaped = File(parent.parentFile, "renamed-outside.txt")
    val file = FileSystemFile(Uri.fromFile(source))
      .withAppContext(
        permissionServiceReturning(
          EnumSet.of(FilePermissionService.Permission.READ, FilePermissionService.Permission.WRITE)
        )
      )

    assertThrows(UnableToCreateException::class.java) {
      file.rename("../renamed-outside.txt")
    }

    assertTrue(source.exists())
    assertFalse(escaped.exists())
  }

  @Test
  fun renameRejectsSingleSegmentSymlinkThatEscapesParentDirectory() {
    val parent = temporaryFolder.newFolder("rename-parent-with-link")
    val source = File(parent, "source.txt").apply {
      writeText("content")
    }
    val escaped = temporaryFolder.newFile("rename-linked-outside.txt")
    createSymbolicLink(File(parent, "linked-file"), escaped)
    val file = FileSystemFile(Uri.fromFile(source))
      .withAppContext(
        permissionServiceReturning(
          EnumSet.of(FilePermissionService.Permission.READ, FilePermissionService.Permission.WRITE)
        )
      )

    assertThrows(UnableToCreateException::class.java) {
      file.rename("linked-file")
    }

    assertTrue(source.exists())
  }

  @Test
  fun renameEncodesNameSoTheFileStaysReadableThroughItsUri() {
    val parent = temporaryFolder.newFolder("rename-parent-with-space")
    val source = File(parent, "source.pdf").apply {
      writeText("content")
    }
    val file = FileSystemFile(Uri.fromFile(source))
      .withAppContext(
        permissionServiceReturning(
          EnumSet.of(FilePermissionService.Permission.READ, FilePermissionService.Permission.WRITE)
        )
      )

    file.rename("My Report.pdf")

    val renamed = File(parent, "My Report.pdf")
    assertTrue(renamed.exists())
    assertEquals(Uri.fromFile(renamed).toString(), file.uri.toString())
    assertTrue(file.exists)
  }

  @Test
  fun renameEncodesDirectoryNameAndKeepsTheTrailingSlash() {
    val parent = temporaryFolder.newFolder("rename-dir-parent-with-space")
    val source = File(parent, "source-dir").apply {
      mkdir()
    }
    val directory = FileSystemDirectory(Uri.fromFile(source))
      .withAppContext(
        permissionServiceReturning(
          EnumSet.of(FilePermissionService.Permission.READ, FilePermissionService.Permission.WRITE)
        )
      )

    directory.rename("My Folder")

    val renamed = File(parent, "My Folder")
    assertTrue(renamed.isDirectory)
    assertEquals("${Uri.fromFile(renamed)}/", directory.uri.toString())
    assertTrue(directory.exists)
  }

  private fun createSymbolicLink(link: File, target: File) {
    Files.createSymbolicLink(link.toPath(), target.toPath())
  }

  private fun permissionServiceReturning(permissions: EnumSet<FilePermissionService.Permission>) =
    object : FilePermissionService() {
      override fun getPathPermissions(
        context: android.content.Context,
        path: String
      ): EnumSet<Permission> = permissions
    }

  // FileSystemPath/SharedObject holds its runtime, MainRuntime holds its AppContext, and
  // AppContext holds its ReactContext all through WeakReferences. Without a strong reference
  // kept here for the lifetime of the test, this context graph can be garbage-collected
  // mid-test, making permission checks fail spuriously with ReactContextLost or
  // InvalidPermissionException instead of the behavior under test.
  private val retainedContexts = mutableListOf<Any>()

  private fun createAppContext(permissionService: FilePermissionService): AppContext {
    val reactContext = BridgeReactContext(RuntimeEnvironment.getApplication())
    retainedContexts.add(reactContext)
    return AppContext(
      object : ModulesProvider {
        override fun getModulesMap(): Map<Class<out Module>, String?> = emptyMap()
        override fun getServices(): List<Class<out Service>> = emptyList()
      },
      expo.modules.core.ModuleRegistry(emptyList(), emptyList()),
      WeakReference(reactContext)
    ).also {
      it.services.register(FilePermissionService::class.java, permissionService)
      retainedContexts.add(it)
    }
  }

  private fun <T : FileSystemPath> T.withAppContext(permissionService: FilePermissionService): T =
    apply {
      runtimeContextHolder = WeakReference(createAppContext(permissionService).runtime)
    }
}
