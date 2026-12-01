package expo.modules.observe.shared.crashreporting

import android.content.Context
import expo.modules.observe.shared.AppMetricsPreferences
import expo.modules.observe.shared.utils.TimeUtils
import java.lang.ref.WeakReference

/**
 * Where a crash report came from. Lets the attribution callback treat an id-less
 * JVM file (a crash before the session existed → orphan) differently from an
 * exit record (attributable to a session of the dead process).
 */
internal sealed interface CrashOrigin {
  data object JvmFile : CrashOrigin

  data class ExitRecord(val pid: Int) : CrashOrigin
}

/**
 * Stores the timestamp of the newest OS exit record already turned into a crash
 * report, so each launch only processes records newer than it.
 */
internal interface LastProcessedExitStore {
  fun get(): Long

  fun set(timestampMillis: Long)
}

internal class PreferencesLastProcessedExitStore(context: Context) : LastProcessedExitStore {
  private val contextRef = WeakReference(context)

  override fun get(): Long =
    contextRef.get()?.let { AppMetricsPreferences.getLastProcessedExitTimestampMillis(it) } ?: 0L

  override fun set(timestampMillis: Long) {
    contextRef.get()?.let { AppMetricsPreferences.setLastProcessedExitTimestampMillis(it, timestampMillis) }
  }
}

/**
 * Next-launch crash processing: turns the previous process's death evidence —
 * pending JVM crash files from `JvmCrashHandler` and OS exit records from
 * `ExitInfoProvider` — into `CrashReport`s, and hands each to `storeReport`.
 */
internal class CrashReportProcessor(
  private val crashFileReader: CrashFileReader,
  private val exitInfoProvider: ExitInfoProvider,
  private val lastProcessedExitStore: LastProcessedExitStore,
  private val appVersion: String?,
  private val storeReport: suspend (
    sessionId: String?,
    origin: CrashOrigin,
    report: CrashReport,
    logDetails: CrashLogDetails
  ) -> Unit
) {
  suspend fun process() {
    crashFileReader.deleteOrphanedTempFiles()

    val allRecords = exitInfoProvider.getExitRecords()
    val cursor = lastProcessedExitStore.get()
    val newRecords = allRecords.filter { it.timestampMillis > cursor }
    val pendingFiles = crashFileReader.listPendingCrashes()

    if (newRecords.isNotEmpty() || pendingFiles.isNotEmpty()) {
      processCrashes(newRecords, pendingFiles)
    }

    // `processCrashes` deleted the files it parsed; sweep any corrupt final files left behind so they
    // don't sit unreadable on disk forever.
    crashFileReader.deleteMalformedFiles()

    // Advance the cursor past every record we saw; the next launch only processes
    // records newer than this.
    // Durability gap: if the process dies between a `delete(file)` above and this
    // `set`, the cursor never advances, so the next launch reprocesses that
    // record — but its JVM file is gone, so the death resurfaces once as a bare
    // EXIT_RECORD orphan. Narrow (needs a second crash on the launch path) and
    // bounded to a single duplicate, so we accept it rather than add a journal.
    val newCursor = allRecords.maxOfOrNull { it.timestampMillis } ?: cursor
    lastProcessedExitStore.set(maxOf(newCursor, cursor))
  }

  private suspend fun processCrashes(
    newRecords: List<ExitRecord>,
    pendingFiles: List<PendingJvmCrash>
  ) {
    val resolvedAppVersion = appVersion ?: "unknown"
    val ingestedAt = TimeUtils.getCurrentTimestampInISOFormat()
    val consumedRecordKeys = mutableSetOf<String>()

    // Files first: when a crash is both a file and a record, the file wins (it
    // has the stack) and its matching record is consumed below.
    for (file in pendingFiles) {
      val matchingRecord = newRecords.firstOrNull { record ->
        record.key !in consumedRecordKeys && record.matches(file)
      }
      // Consume the matching record so it isn't also delivered as its own bare report.
      matchingRecord?.let { consumedRecordKeys += it.key }

      storeReport(
        file.sessionId,
        CrashOrigin.JvmFile,
        file.toCrashReport(ingestedAt, resolvedAppVersion),
        CrashLogDetails(exceptionType = file.exceptionClass, stackFrames = file.stackFrames)
      )
      crashFileReader.delete(file)
    }

    // No record-vs-record dedup: the OS emits one `ApplicationExitInfo` per
    // process death, so two crash-class records (e.g. CRASH_NATIVE and SIGNALED)
    // never describe the same death. `consumedRecordKeys` only suppresses a
    // record already covered by a richer JVM file above.
    for (record in newRecords) {
      if (record.key in consumedRecordKeys || !record.isReported) {
        continue
      }
      storeReport(
        null,
        CrashOrigin.ExitRecord(record.pid),
        record.toCrashReport(ingestedAt, resolvedAppVersion),
        CrashLogDetails(noLowMemoryKillSupport = record.mayBeUnreportedLowMemoryKill)
      )
    }
  }
}
