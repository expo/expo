package expo.modules.filesystem

import android.webkit.URLUtil
import expo.modules.filesystem.unifiedfile.JavaFile
import expo.modules.filesystem.unifiedfile.SAFDocumentFile
import expo.modules.filesystem.unifiedfile.UnifiedFileInterface
import expo.modules.kotlin.services.FilePermissionService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Tracks active OkHttp calls by UUID so they can be cancelled from JS via `cancelDownloadAsync`.
 */
class DownloadTaskStore {
  private val activeCalls = ConcurrentHashMap<String, Call>()

  fun store(call: Call, forUUID: String) {
    activeCalls[forUUID] = call
  }

  fun cancel(uuid: String) {
    activeCalls.remove(uuid)?.cancel()
  }

  fun remove(uuid: String) {
    activeCalls.remove(uuid)
  }
}

/** Shared OkHttpClient instance reused across all downloads. */
private val sharedHttpClient = OkHttpClient()

/**
 * Executes a file download with optional progress reporting.
 *
 * When [downloadUUID] is non-null, the response body is streamed through a manual byte-copy loop
 * that emits `downloadProgress` events via [emitProgress]. Progress events are throttled to fire at
 * most once every [PROGRESS_THROTTLE_MS] milliseconds; a final event is always sent after the
 * read loop finishes, even when the server omits the content length.
 *
 * When [downloadUUID] is null the response body is copied with `InputStream.copyTo` and no progress
 * events are emitted.
 */
suspend fun downloadFileWithStore(
  url: URI,
  to: FileSystemPath,
  options: DownloadOptions?,
  downloadUUID: String?,
  downloadStore: DownloadTaskStore,
  emitProgress: (uuid: String, bytesWritten: Long, totalBytes: Long) -> Unit
): URI {
  to.validatePermission(FilePermissionService.Permission.WRITE)
  return downloadFileWithStore(
    url,
    to.file,
    to is FileSystemDirectory,
    options,
    downloadUUID,
    downloadStore,
    emitProgress
  )
}

/**
 * Downloads [url] into [to], which is a directory when [toDirectory] is true and a file otherwise.
 * The caller checks the WRITE permission of the destination.
 */
internal suspend fun downloadFileWithStore(
  url: URI,
  to: UnifiedFileInterface,
  toDirectory: Boolean,
  options: DownloadOptions?,
  downloadUUID: String?,
  downloadStore: DownloadTaskStore,
  emitProgress: (uuid: String, bytesWritten: Long, totalBytes: Long) -> Unit
): URI {
  val requestBuilder = Request.Builder().url(url.toURL())
  options?.headers?.forEach { (key, value) ->
    requestBuilder.addHeader(key, value)
  }

  val request = requestBuilder.build()
  val response = executeRequest(request, downloadUUID, downloadStore)

  try {
    return response.use { activeResponse ->
      if (!activeResponse.isSuccessful) {
        throw UnableToDownloadException("response has status: ${activeResponse.code}")
      }

      val contentDisposition = activeResponse.headers["content-disposition"]
      val contentType = activeResponse.headers["content-type"]
      val fileName = URLUtil.guessFileName(url.toString(), contentDisposition, contentType)

      val idempotent = options?.idempotent == true
      // True when the destination did not exist before this call, so a failed download can remove it.
      var createdHere = false
      val destination: UnifiedFileInterface = if (toDirectory) {
        val (child, created) = resolveChildDestination(to, fileName)
          ?: throw UnableToDownloadException("the response does not give a valid file name")
        createdHere = created
        child
      } else {
        when (to) {
          is SAFDocumentFile, is JavaFile -> to
          else -> throw UnableToDownloadException("Invalid destination file type")
        }
      }

      if (!createdHere) {
        if (!destination.exists()) {
          createdHere = true
        } else if (!idempotent) {
          throw DestinationAlreadyExistsException()
        }
      }

      // An existing destination gets the body only after the download is complete, so a failed
      // download keeps the old content. The temporary file is in the app cache directory, so a
      // process kill does not leave it next to the user's files.
      val tempFile = if (createdHere) {
        null
      } else {
        File.createTempFile("expo-download", null)
      }
      try {
        val result = if (destination is File) {
          destination.toURI()
        } else {
          URI.create(destination.uri.toString())
        }
        val body = activeResponse.body ?: throw UnableToDownloadException("response body is null")
        body.byteStream().use { input ->
          (tempFile?.outputStream() ?: destination.outputStream()).use { output ->
            if (downloadUUID != null) {
              streamWithProgress(input, output, body.contentLength(), downloadUUID, emitProgress)
            } else {
              input.copyTo(output)
            }
          }
        }
        // A rename replaces a local file in one step. It works only on the same volume as the app
        // cache, and SAF has no such operation, so the other destinations are overwritten in place.
        if (tempFile != null && !(destination is File && tempFile.renameTo(destination))) {
          tempFile.inputStream().use { input ->
            destination.outputStream().use { output -> input.copyTo(output) }
          }
        }
        result
      } catch (e: Throwable) {
        if (createdHere) {
          destination.delete()
        }
        throw e
      } finally {
        tempFile?.delete()
      }
    }
  } finally {
    if (downloadUUID != null) {
      downloadStore.remove(downloadUUID)
    }
  }
}

/**
 * Enqueues the HTTP [request] and suspends until a response arrives.
 *
 * When [downloadUUID] is non-null, the in-flight call is registered in [downloadStore]
 * so it can be cancelled from JS.
 */
private suspend fun executeRequest(
  request: Request,
  downloadUUID: String?,
  downloadStore: DownloadTaskStore
): Response = suspendCancellableCoroutine { continuation ->
  val call = sharedHttpClient.newCall(request)

  if (downloadUUID != null) {
    downloadStore.store(call, downloadUUID)
  }

  continuation.invokeOnCancellation {
    call.cancel()
    if (downloadUUID != null) {
      downloadStore.remove(downloadUUID)
    }
  }

  call.enqueue(object : Callback {
    override fun onResponse(call: Call, response: Response) {
      continuation.resume(response)
    }
    override fun onFailure(call: Call, e: IOException) {
      if (!continuation.isCancelled) {
        continuation.resumeWithException(e)
      }
    }
  })
}

/** Minimum interval between progress events in milliseconds. */
private const val PROGRESS_THROTTLE_MS = 100L

/**
 * Copies bytes from [input] to [output] while emitting throttled progress events.
 *
 * Events fire when at least [PROGRESS_THROTTLE_MS] have elapsed since the last event.
 * A final event is emitted after the read loop completes, even when [contentLength] is `-1`.
 *
 * Checks for coroutine cancellation on each read iteration so that the download
 * can be interrupted promptly when the caller cancels.
 */
internal suspend fun streamWithProgress(
  input: InputStream,
  output: OutputStream,
  contentLength: Long,
  uuid: String,
  emitProgress: (uuid: String, bytesWritten: Long, totalBytes: Long) -> Unit,
  currentTimeProvider: () -> Long = System::currentTimeMillis
) = withContext(Dispatchers.IO) {
  val buffer = ByteArray(8192)
  var bytesRead: Int
  var totalRead = 0L
  var lastUpdateTime = 0L

  while (input.read(buffer).also { bytesRead = it } != -1) {
    currentCoroutineContext().ensureActive()
    output.write(buffer, 0, bytesRead)
    totalRead += bytesRead

    val now = currentTimeProvider()
    val timeSinceLastUpdate = now - lastUpdateTime
    val shouldThrottle = timeSinceLastUpdate < PROGRESS_THROTTLE_MS

    if (!shouldThrottle) {
      lastUpdateTime = now
      emitProgress(uuid, totalRead, contentLength)
    }
  }

  emitProgress(uuid, totalRead, contentLength)
}
