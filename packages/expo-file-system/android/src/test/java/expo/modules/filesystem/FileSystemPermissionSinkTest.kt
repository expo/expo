package expo.modules.filesystem

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import com.facebook.react.bridge.BridgeReactContext
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModulesProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.services.FilePermissionService
import expo.modules.kotlin.services.Service
import java.io.File
import java.lang.ref.WeakReference
import java.net.URI
import java.util.EnumSet
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

// These sinks reach the filesystem through the raw UnifiedFileInterface, which opens files under
// the process UID. In Expo Go that UID is shared by every experience, so the FilePermissionService
// is the only thing keeping one experience out of another's files. These tests pin the checks that
// keep the network sinks behind that service.
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.R])
class FileSystemPermissionSinkTest {
  @get:Rule
  val temporaryFolder = TemporaryFolder()

  @Test
  fun uploadRequiresReadPermissionBeforeOpeningSourceFile() {
    val source = temporaryFolder.newFile("upload-source.txt").apply {
      writeText("secret")
    }
    val file = FileSystemFile(Uri.fromFile(source))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.WRITE)))

    assertThrows(InvalidPermissionException::class.java) {
      runBlocking {
        FileSystemUploadTask().start("https://127.0.0.1:1/collect", file, UploadTaskOptions())
      }
    }
  }

  // The module bindings already validate WRITE before calling start()/resume(). This pins the same
  // check at the sink, so a future caller that skips the binding cannot resolve a destination it is
  // not allowed to write to.
  @Test
  fun downloadRequiresWritePermissionOnDestinationBeforeResolvingIt() {
    val destination = temporaryFolder.newFile("download-target.txt")
    val file = FileSystemFile(Uri.fromFile(destination))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.READ)))

    assertThrows(InvalidPermissionException::class.java) {
      resolveDownloadDestination(file, URI("https://127.0.0.1:1/file.txt"))
    }
  }

  // The file name comes from the URL, and the URL can come from a server or a message. Only the
  // directory passed the permission check, so a name that decodes to "../.." must not move the
  // write to another place in the app's data.
  @Test
  fun downloadIntoDirectoryDoesNotWriteOutsideThatDirectory() {
    val dataDir = temporaryFolder.newFolder("data")
    val preferences = File(dataDir, "shared_prefs/settings.xml").apply {
      parentFile!!.mkdirs()
      writeText("original")
    }
    val downloads = File(dataDir, "files/downloads").apply { mkdirs() }
    val directory = FileSystemDirectory(Uri.fromFile(downloads))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.WRITE)))

    val server = MockWebServer()
    server.enqueue(MockResponse().setBody("from the server"))
    server.start()
    try {
      val url = server.url("/").toString() + "%2e%2e%2f%2e%2e%2fshared_prefs%2fsettings.xml/"
      runBlocking {
        try {
          FileSystemDownloadTask().start(URI(url), directory, null)
        } catch (e: UnableToDownloadException) {
          // Refusing the download is fine. Writing outside the directory is not.
        }
      }
    } finally {
      server.shutdown()
    }

    assertEquals("original", preferences.readText())
  }

  @Test
  fun downloadDestinationIsAlwaysADirectChildOfTheDirectory() {
    val downloads = temporaryFolder.newFolder("data", "files", "downloads")
    val directory = FileSystemDirectory(Uri.fromFile(downloads))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.WRITE)))

    listOf(
      "https://example.invalid/%2e%2e%2f%2e%2e%2fshared_prefs%2fsettings.xml/",
      "https://example.invalid/..%2F..%2Fshared_prefs%2Fsettings.xml/",
      "https://example.invalid/x/..%2f.expo-internal%2fkey.bundle/?v=1#frag",
      "https://example.invalid/%2e%2e%2f%2e%2e%2fnewdir%2fpwn.txt/",
      "https://example.invalid/..%5c..%5cpwn.txt",
      "https://example.invalid/%2e%2e/",
      "https://example.invalid/a/..",
      "https://example.invalid/a/."
    ).forEach { url ->
      val destination = try {
        resolveDownloadDestination(directory, URI(url)) as File
      } catch (e: UnableToDownloadException) {
        return@forEach
      }
      assertEquals(url, downloads.canonicalFile, destination.canonicalFile.parentFile)
      assertFalse(url, destination.canonicalFile == downloads.canonicalFile)
    }
  }

  // The checks above must not change the names that ordinary URLs give.
  @Test
  fun downloadDestinationKeepsTheNameFromOrdinaryUrls() {
    val downloads = temporaryFolder.newFolder("downloads")
    val directory = FileSystemDirectory(Uri.fromFile(downloads))
      .withAppContext(permissionServiceReturning(EnumSet.of(FilePermissionService.Permission.WRITE)))

    mapOf(
      "https://example.invalid/docs/report-2026.pdf" to "report-2026.pdf",
      "https://example.invalid/docs/report.pdf/" to "report.pdf",
      "https://example.invalid/docs/report%20final.pdf?v=1#top" to "report final.pdf",
      "https://example.invalid/" to "download",
      "https://example.invalid" to "download"
    ).forEach { (url, name) ->
      val destination = resolveDownloadDestination(directory, URI(url)) as File
      assertEquals(url, File(downloads, name), File(destination.path))
    }
  }

  // A copy into a directory names the new file after the source. A content provider chooses the
  // display name of its files, so the name can be "../x". Only the destination directory passed
  // the permission check, and an overwrite deletes what is already at the target.
  @Test
  fun copyIntoDirectoryDoesNotUseAProviderNameThatLeavesTheDirectory() {
    val dataDir = temporaryFolder.newFolder("data")
    val victim = File(dataDir, "other/victim.txt").apply {
      parentFile!!.mkdirs()
      writeText("original")
    }
    val destination = File(dataDir, "mine").apply { mkdirs() }
    NamedFileProvider.content = temporaryFolder.newFile("provider-file.txt").apply { writeText("from the provider") }
    Robolectric.buildContentProvider(NamedFileProvider::class.java).create(NamedFileProvider.AUTHORITY)

    val allowAll = permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java))
    val source = FileSystemFile(
      Uri.parse("content://${NamedFileProvider.AUTHORITY}/file?displayName=..%2Fother%2Fvictim.txt")
    ).withAppContext(allowAll)
    val directory = FileSystemDirectory(Uri.fromFile(destination)).withAppContext(allowAll)

    runBlocking {
      try {
        source.copy(directory, RelocationOptions(overwrite = true))
      } catch (e: Exception) {
        // Refusing the copy is fine. Writing outside the directory is not.
      }
    }

    assertEquals("original", victim.readText())
  }

  // The name of "file:///a/b/.." is "..", so the target of a copy into a directory would be the
  // parent of that directory. An overwrite would then delete the parent with all its children.
  @Test
  fun copyOfADirectoryNamedDotDotDoesNotDeleteTheParentOfTheDestination() {
    val dataDir = temporaryFolder.newFolder("data")
    val sibling = File(dataDir, "files/other/keep.txt").apply {
      parentFile!!.mkdirs()
      writeText("keep")
    }
    val destination = File(dataDir, "files/mine").apply { mkdirs() }
    val sourceChild = File(dataDir, "cache/mine/x").apply { mkdirs() }

    val allowAll = permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java))
    val source = FileSystemDirectory(Uri.parse("${Uri.fromFile(sourceChild)}/..")).withAppContext(allowAll)
    val directory = FileSystemDirectory(Uri.fromFile(destination)).withAppContext(allowAll)

    runBlocking {
      try {
        source.copy(directory, RelocationOptions(overwrite = true))
      } catch (e: Exception) {
        // Refusing the copy is fine. Deleting outside the directory is not.
      }
    }

    assertEquals("keep", sibling.takeIf { it.exists() }?.readText())
  }

  // The containment check runs on every copy into a directory. It must not refuse ordinary names,
  // also not a name with a backslash, which is a normal character in a file name on Android.
  @Test
  fun copyIntoDirectoryStillWorksForOrdinaryNames() {
    val root = temporaryFolder.newFolder("data")
    val allowAll = permissionServiceReturning(EnumSet.allOf(FilePermissionService.Permission::class.java))
    val destination = File(root, "destination").apply { mkdirs() }
    val directory = FileSystemDirectory(Uri.fromFile(destination)).withAppContext(allowAll)

    val localFile = File(root, "back\\slash.txt").apply { writeText("local") }
    val localDirectory = File(root, "tree").apply {
      File(this, "nested").mkdirs()
      File(this, "nested/leaf.txt").writeText("leaf")
    }
    NamedFileProvider.content = temporaryFolder.newFile("provider-file.txt").apply { writeText("from the provider") }
    Robolectric.buildContentProvider(NamedFileProvider::class.java).create(NamedFileProvider.AUTHORITY)

    runBlocking {
      FileSystemFile(Uri.fromFile(localFile)).withAppContext(allowAll)
        .copy(directory, RelocationOptions())
      FileSystemDirectory(Uri.fromFile(localDirectory)).withAppContext(allowAll)
        .copy(directory, RelocationOptions())
      FileSystemFile(Uri.parse("content://${NamedFileProvider.AUTHORITY}/file?displayName=shared.txt"))
        .withAppContext(allowAll)
        .copy(directory, RelocationOptions())
    }

    assertEquals("local", File(destination, "back\\slash.txt").readText())
    assertEquals("leaf", File(destination, "tree/nested/leaf.txt").readText())
    assertEquals("from the provider", File(destination, "shared.txt").readText())
  }

  // Watching a directory leaks the names of the files inside it and every change to them, so it
  // needs read permission just like reading them would.
  @Test
  fun watchingRequiresReadPermissionOnTheWatchedPath() {
    val watched = temporaryFolder.newFolder("watched")
    val appContext = createAppContext(
      permissionServiceReturning(EnumSet.noneOf(FilePermissionService.Permission::class.java))
    )

    assertThrows(WatcherPermissionException::class.java) {
      FileSystemWatcher(appContext, Uri.fromFile(watched), null)
    }
  }

  private fun permissionServiceReturning(permissions: EnumSet<FilePermissionService.Permission>) =
    object : FilePermissionService() {
      override fun getPathPermissions(
        context: android.content.Context,
        path: String
      ): EnumSet<Permission> = permissions
    }

  // See the matching note in FileSystemFileTest: the context graph is held through
  // WeakReferences, so it has to be retained here for the lifetime of the test or permission
  // checks fail spuriously with ReactContextLost instead of the behavior under test.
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

// Serves one file and reports the `displayName` query parameter as its name, the same as
// androidx FileProvider does.
class NamedFileProvider : ContentProvider() {
  companion object {
    const val AUTHORITY = "expo.modules.filesystem.test.named"
    lateinit var content: File
  }

  override fun onCreate() = true

  override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor =
    MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME)).apply {
      addRow(arrayOf(uri.getQueryParameter("displayName")))
    }

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor =
    ParcelFileDescriptor.open(content, ParcelFileDescriptor.MODE_READ_ONLY)

  override fun getType(uri: Uri): String? = "text/plain"

  override fun insert(uri: Uri, values: ContentValues?): Uri? = null

  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0

  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0
}
