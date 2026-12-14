package expo.modules.filesystem

import android.provider.DocumentsContract
import androidx.documentfile.provider.DocumentFile
import androidx.test.platform.app.InstrumentationRegistry
import expo.modules.filesystem.unifiedfile.SAFDocumentFile
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import java.net.URI

/**
 * `downloadFileAsync` into Storage Access Framework destinations. A SAF directory has no path to
 * build the destination from, so the download has to find or create the document by name and
 * follow the same `idempotent` rule as a local destination.
 */
class FileSystemDownloadSAFTest {
  private val context = InstrumentationRegistry.getInstrumentation().targetContext
  private val server = MockWebServer()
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
    server.start()
  }

  @After
  fun tearDown() {
    server.shutdown()
  }

  private fun download(
    to: DocumentFile,
    toDirectory: Boolean,
    idempotent: Boolean = false,
    downloadUUID: String? = null
  ): URI = runBlocking {
    downloadFileWithStore(
      url = server.url("/file").toUri(),
      to = SAFDocumentFile(context, to.uri),
      toDirectory = toDirectory,
      options = DownloadOptions(idempotent = idempotent),
      downloadUUID = downloadUUID,
      downloadStore = DownloadTaskStore(),
      emitProgress = { _, _, _ -> }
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
  fun reportsProgressDownloadsIntoADirectoryToo() {
    enqueue("downloaded")

    download(root, toDirectory = true, downloadUUID = "download-1")

    assertEquals("downloaded", root.findFile("report.txt")!!.readText())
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
    server.enqueue(
      MockResponse()
        .addHeader("Content-Disposition", "attachment; filename=\"report.txt\"")
        .setBody("x".repeat(64 * 1024))
        .setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY)
    )

    assertThrows(Exception::class.java) {
      download(root, toDirectory = true)
    }

    assertEquals(emptyList<String>(), root.listFiles().map { it.name })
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
