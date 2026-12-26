package expo.modules.filesystem

import android.net.Uri
import android.provider.DocumentsContract
import androidx.documentfile.provider.DocumentFile
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.filesystem.unifiedfile.JavaFile
import expo.modules.filesystem.unifiedfile.SAFDocumentFile
import expo.modules.filesystem.unifiedfile.UnifiedFileInterface
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import java.io.File
import java.io.IOException
import java.net.URI

/**
 * `downloadFileAsync` into Storage Access Framework destinations. A SAF directory has no path to
 * build the destination from, so the download has to find or create the document by name and
 * follow the same `idempotent` rule as a local destination.
 */
class FileSystemDownloadSAFTest {
  private val context = InstrumentationRegistry.getInstrumentation().targetContext
  private val server = MockWebServer()
  private val localDirectory = File(context.cacheDir, "download-test")
  private lateinit var root: DocumentFile

  @Before
  fun setUp() {
    val rootUri = DocumentsContract.buildTreeDocumentUri(
      TestStorageProvider.AUTHORITY,
      TestStorageProvider.ROOT_DOC_ID
    )
    root = DocumentFile.fromTreeUri(context, rootUri)!!.apply {
      listFiles().forEach { it.delete() }
    }
    localDirectory.deleteRecursively()
    localDirectory.mkdirs()
    server.start()
  }

  @After
  fun tearDown() {
    server.shutdown()
    localDirectory.deleteRecursively()
  }

  // The request must reach the server and fail while the body is read. A request that fails earlier
  // never creates or opens the destination, so it would say nothing about the cleanup.
  private fun assertFailsInTheBody(download: () -> Unit) {
    assertThrows(IOException::class.java) { download() }
    assertEquals(1, server.requestCount)
  }

  private fun download(
    to: DocumentFile,
    toDirectory: Boolean,
    idempotent: Boolean = false,
    downloadUUID: String? = null,
    emitProgress: (uuid: String, bytesWritten: Long, totalBytes: Long) -> Unit = { _, _, _ -> }
  ): URI = download(SAFDocumentFile(context, to.uri), toDirectory, idempotent, downloadUUID, emitProgress)

  private fun download(
    to: UnifiedFileInterface,
    toDirectory: Boolean,
    idempotent: Boolean = false,
    downloadUUID: String? = null,
    emitProgress: (uuid: String, bytesWritten: Long, totalBytes: Long) -> Unit = { _, _, _ -> }
  ): URI = runBlocking {
    downloadFileWithStore(
      url = server.url("/file").toUri(),
      to = to,
      toDirectory = toDirectory,
      options = DownloadOptions(idempotent = idempotent),
      downloadUUID = downloadUUID,
      downloadStore = DownloadTaskStore(),
      emitProgress = emitProgress
    )
  }

  private fun enqueueBrokenBody() {
    server.enqueue(
      MockResponse()
        .addHeader("Content-Disposition", "attachment; filename=\"report.txt\"")
        .setBody("x".repeat(64 * 1024))
        .setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY)
    )
  }

  private fun enqueue(body: String, fileName: String = "report.txt") {
    server.enqueue(
      MockResponse()
        .addHeader("Content-Disposition", "attachment; filename=\"$fileName\"")
        .setBody(body)
    )
  }

  private fun DocumentFile.readText() =
    context.contentResolver.openInputStream(uri)!!.use { it.readBytes().decodeToString() }

  private fun DocumentFile.writeText(text: String) =
    context.contentResolver.openOutputStream(uri, "wt")!!.use { it.write(text.toByteArray()) }

  @Test
  fun createsTheFileNamedByTheResponseInADirectory() {
    enqueue("downloaded")

    val result = download(root, toDirectory = true)

    val file = root.findFile("report.txt")!!
    assertEquals("downloaded", file.readText())
    assertEquals(file.uri.toString(), result.toString())
  }

  @Test
  fun reportsProgressForADownloadIntoADirectory() {
    enqueue("downloaded")
    val events = mutableListOf<Triple<String, Long, Long>>()

    download(root, toDirectory = true, downloadUUID = "download-1") { uuid, written, total ->
      events += Triple(uuid, written, total)
    }

    assertEquals("downloaded", root.findFile("report.txt")!!.readText())
    assertEquals(Triple("download-1", 10L, 10L), events.last())
  }

  @Test
  fun keepsAnExistingFileInADirectoryWhenNotIdempotent() {
    root.createFile("text/plain", "report.txt")!!.writeText("original")
    enqueue("downloaded")

    assertThrows(DestinationAlreadyExistsException::class.java) {
      download(root, toDirectory = true)
    }

    assertEquals(listOf("report.txt"), root.listFiles().map { it.name })
    assertEquals("original", root.findFile("report.txt")!!.readText())
  }

  @Test
  fun replacesAnExistingFileInADirectoryWhenIdempotent() {
    root.createFile("text/plain", "report.txt")!!.writeText("a much longer original content")
    enqueue("short")

    download(root, toDirectory = true, idempotent = true)

    // One document, and no bytes of the longer old content after the new ones.
    assertEquals(listOf("report.txt"), root.listFiles().map { it.name })
    assertEquals("short", root.findFile("report.txt")!!.readText())
  }

  @Test
  fun removesTheDocumentItCreatedWhenTheDownloadFails() {
    enqueueBrokenBody()

    assertFailsInTheBody {
      download(root, toDirectory = true)
    }

    assertEquals(emptyList<String>(), root.listFiles().map { it.name })
  }

  // The user's document was there before the download, so a failed overwrite must keep its content.
  @Test
  fun keepsAnExistingDocumentWhenAnIdempotentDownloadFails() {
    root.createFile("text/plain", "report.txt")!!.writeText("original")
    enqueueBrokenBody()

    assertFailsInTheBody {
      download(root, toDirectory = true, idempotent = true)
    }

    assertEquals(listOf("report.txt"), root.listFiles().map { it.name })
    assertEquals("original", root.findFile("report.txt")!!.readText())
  }

  @Test
  fun keepsAnExistingLocalFileWhenAnIdempotentDownloadFails() {
    val file = File(localDirectory, "target.txt").apply { writeText("original") }
    enqueueBrokenBody()

    assertFailsInTheBody {
      download(JavaFile(Uri.fromFile(file)), toDirectory = false, idempotent = true)
    }

    assertEquals("original", file.readText())
    // The temporary file of the failed download is gone too.
    assertEquals(listOf("target.txt"), localDirectory.list()!!.toList())
  }

  @Test
  fun replacesAnExistingLocalFileWhenIdempotent() {
    val file = File(localDirectory, "target.txt").apply { writeText("a much longer original content") }
    enqueue("short")

    download(JavaFile(Uri.fromFile(file)), toDirectory = false, idempotent = true)

    assertEquals("short", file.readText())
    assertEquals(listOf("target.txt"), localDirectory.list()!!.toList())
  }

  // Same rule as for SAF: without it, a retry fails with "destination already exists".
  @Test
  fun removesTheLocalFileItCreatedWhenTheDownloadFails() {
    enqueueBrokenBody()

    assertFailsInTheBody {
      download(JavaFile(Uri.fromFile(localDirectory)), toDirectory = true)
    }

    assertEquals(emptyList<String>(), localDirectory.list()!!.toList())
  }

  @Test
  fun keepsAnExistingFileDestinationWhenNotIdempotent() {
    val file = root.createFile("text/plain", "target.txt")!!.apply { writeText("original") }
    enqueue("downloaded")

    assertThrows(DestinationAlreadyExistsException::class.java) {
      download(file, toDirectory = false)
    }

    assertEquals("original", file.readText())
  }

  @Test
  fun replacesAnExistingFileDestinationWhenIdempotent() {
    val file = root.createFile("text/plain", "target.txt")!!.apply {
      writeText("a much longer original content")
    }
    enqueue("short")

    val result = download(file, toDirectory = false, idempotent = true)

    assertEquals("short", file.readText())
    assertEquals(file.uri.toString(), result.toString())
  }
}
