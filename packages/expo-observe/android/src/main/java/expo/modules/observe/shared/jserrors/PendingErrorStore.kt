package expo.modules.observe.shared.jserrors

import android.content.Context
import android.os.Process
import android.util.Log
import expo.modules.observe.shared.writeCrashFileIfGranted
import java.io.File
import java.util.UUID
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Durable store for fatal JavaScript errors, and for integration errors that are reported just
 * before the process can end (see [IntegrationReports.reportIntegrationError]).
 *
 * A fatal error terminates the process moments after the `global.ErrorUtils` handler returns, so the
 * normal async (coroutine + Room) log path can race the shutdown and lose the record. Instead, the
 * fatal path writes the error to a small JSON file **synchronously** on the calling thread (no
 * coroutine, no database) before React Native tears the app down. On the next launch the pending
 * files are drained into the regular log pipeline as `js.exception` events.
 */
internal object PendingErrorStore {
  private const val TAG = "AppMetrics"

  /** Caps how many pending files are kept/ingested, so a crash-on-launch loop can't pile up files. */
  private const val MAX_PENDING_ERRORS = 5

  /**
   * The single error captured at write time. Carries the owning session id and timestamp resolved at
   * write time, since by drain time (next launch) the main session has rotated.
   */
  @Serializable
  data class PendingError(
    val source: String,
    val type: String? = null,
    val message: String,
    val stacktrace: String? = null,
    /**
     * `null` for an integration error reported before the main session started. Then [processId]
     * finds the session.
     */
    val sessionId: String?,
    val timestamp: String,
    /** `null` in a file that an earlier version wrote, which means `true`. */
    val isFatal: Boolean? = null,
    val code: String? = null,
    /** The name of the integration that reported the error, if any. */
    val integration: String? = null,
    /** The process that wrote the error. `null` in a file that an earlier version wrote. */
    val processId: Int? = null
  ) {
    /**
     * Whether this process wrote the error. A later process can get the same pid, so the error must
     * also be from after [processStartTimestamp], the start of this process.
     */
    fun isFromCurrentProcess(processStartTimestamp: String): Boolean =
      processId == Process.myPid() && timestamp >= processStartTimestamp
  }

  /**
   * Writes an error to disk synchronously. Best-effort: any failure is swallowed (we're on the
   * way to a crash and must not throw out of the error handler).
   */
  fun write(context: Context, error: PendingError) {
    writeCrashFileIfGranted {
      runCatching {
        val directory = directory(context)
        val fileName = "${error.timestamp}-${UUID.randomUUID()}.json"
        val target = File(directory, fileName)
        // Write to a temp file then rename, so an interrupted process never leaves a half-written file.
        val temp = File(directory, "$fileName.tmp")
        temp.writeText(Json.encodeToString(error))
        temp.renameTo(target)
      }
    }
  }

  /**
   * Reads all pending errors oldest-first and removes their files. Returns the decoded errors so the
   * caller can ingest them. Corrupt files are deleted and skipped.
   */
  fun drain(context: Context): List<PendingError> {
    val directory = directory(context)
    val allFiles = directory.listFiles() ?: return emptyList()

    // Delete leftover temp files from a `write` whose rename didn't complete, so they can't pile up.
    allFiles.filter { it.extension == "tmp" }.forEach { it.delete() }

    // File names are prefixed with an ISO-8601 timestamp, so lexicographic order is chronological.
    val files = allFiles.filter { it.extension == "json" }.sortedBy { it.name }

    val overflow = (files.size - MAX_PENDING_ERRORS).coerceAtLeast(0)
    if (overflow > 0) {
      Log.w(TAG, "Dropping $overflow pending error file(s) past the $MAX_PENDING_ERRORS cap.")
    }

    val errors = mutableListOf<PendingError>()
    files.forEachIndexed { index, file ->
      if (index >= overflow) {
        runCatching { Json.decodeFromString<PendingError>(file.readText()) }
          .getOrNull()
          ?.let { errors.add(it) }
      }
      // Delete every file we touch (overflow and corrupt included) so the directory can't grow.
      file.delete()
    }
    return errors
  }

  /** The directory holding pending-error files, under `noBackupFilesDir` so they're not backed up. */
  internal fun directory(context: Context): File =
    File(context.noBackupFilesDir, "ExpoAppMetrics/pending-errors").apply { mkdirs() }
}
