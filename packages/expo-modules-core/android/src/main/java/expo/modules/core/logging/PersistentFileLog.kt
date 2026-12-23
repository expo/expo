package expo.modules.core.logging

import java.io.File
import java.io.IOException
import java.io.PrintWriter
import java.nio.charset.Charset

/**
 * A thread-safe class for reading and writing line-separated strings to a flat file
 * The main use case is for logging specific errors or events, and ensuring that the logs
 * persist across application crashes and restarts (for example, logcat can only read system logs
 * for the current process, and cannot access anything logged before the current process started).
 *
 * All write access to the file goes through asynchronous public methods managed by
 * a static serial dispatch queue implemented with Kotlin coroutines. This ensures that
 * multiple instances accessing the file will have thread-safe access.
 *
 * The only operations supported are
 * - Read the file (synchronous)
 * - Append one or more entries to the file
 * - Filter the file (only retain entries that pass the filter check)
 * - Clear the file (remove all entries)
 *
 */
class PersistentFileLog(
  category: String,
  filesDirectory: File
) {
  private val filePath = "${filesDirectory.path}/$FILE_NAME_PREFIX.$category"

  init {
    ensureFileExists()
  }

  /**
   * Read entries from log file
   */
  fun readEntries(): List<String> {
    if (0L == getFileSize()) {
      return listOf()
    }
    return readFileLinesOrClearSync()
  }

  /**
   * Append entry to the log file
   * Since logging may not require a result handler, the handler parameter is optional
   */
  fun appendEntry(entry: String, completionHandler: ((_: Error?) -> Unit) = { }) {
    queue.add {
      try {
        // Cap a single entry, so one huge message can't become a line that no reader can hold.
        val capped = entry.take(MAX_ENTRY_CHARS)
        val text = when (this.getFileSize()) {
          0L -> capped
          else -> {
            "\n" + capped
          }
        }
        this.appendTextToFile(text)
        completionHandler.invoke(null)
      } catch (e: Error) {
        completionHandler.invoke(e)
      } catch (e: IOException) {
        completionHandler.invoke(Error(e))
      }
    }
  }

  /**
   * Filter existing entries and remove ones where filter(entry) == false
   */
  fun purgeEntriesNotMatchingFilter(filter: (_: String) -> Boolean, completionHandler: (_: Exception?) -> Unit) {
    queue.add {
      try {
        val contents = this.readFileLinesOrClearSync()
        val reducedContents = contents.filter(filter)
        this.writeFileLinesSync(reducedContents)
        completionHandler.invoke(null)
      } catch (e: Throwable) {
        completionHandler.invoke(Exception(e))
      }
    }
  }

  /**
   * Clear all entries from the log file
   */
  fun clearEntries(completionHandler: (_: Error?) -> Unit) {
    queue.add {
      try {
        // Clearing the file can be done by writing an empty string to it
        PrintWriter(File(filePath)).use { writer ->
          writer.print("")
        }
        completionHandler.invoke(null)
      } catch (e: Error) {
        completionHandler.invoke(e)
      }
    }
  }

  // Private functions

  private fun ensureFileExists() {
    val fd = File(filePath)
    if (!fd.exists()) {
      val success = fd.createNewFile()
      if (!success) {
        throw IOException("Unable to create file at path $filePath")
      }
    }
  }

  private fun getFileSize(): Long {
    val file = File(filePath)
    if (!file.exists()) {
      return 0L
    }

    return runCatching {
      file.length()
    }.getOrDefault(0L)
  }

  private fun appendTextToFile(text: String) {
    File(filePath).appendText(text, Charset.defaultCharset())
  }

  /**
   * Reads the file, or clears it and returns nothing when it is larger than [MAX_FILE_BYTES].
   * Reading a huge file whole can run out of memory, and a purge that can't read the file
   * can never shrink it.
   */
  private fun readFileLinesOrClearSync(): List<String> {
    if (getFileSize() > MAX_FILE_BYTES) {
      File(filePath).writeText("", Charset.defaultCharset())
      return listOf()
    }
    return readFileLinesSync()
  }

  private fun readFileLinesSync(): List<String> {
    return File(filePath).readLines(Charset.defaultCharset()).filter { line -> line.isNotEmpty() }
  }

  private fun writeFileLinesSync(entries: List<String>) {
    File(filePath).writeText(entries.joinToString("\n"), Charset.defaultCharset())
  }

  companion object {
    private val queue = PersistentFileLogSerialDispatchQueue()
    private const val FILE_NAME_PREFIX = "dev.expo.modules.core.logging"
    private const val MAX_ENTRY_CHARS = 16 * 1024
    private const val MAX_FILE_BYTES = 4L * 1024 * 1024
  }
}
