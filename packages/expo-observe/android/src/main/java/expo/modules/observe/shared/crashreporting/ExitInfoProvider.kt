package expo.modules.observe.shared.crashreporting

import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import androidx.annotation.RequiresApi
import expo.modules.observe.shared.utils.TimeUtils
import java.io.InputStream
import kotlin.math.abs

internal data class ExitRecord(
  /** One of the `ApplicationExitInfo.REASON_*` constants. */
  val reason: Int,
  val status: Int,
  val description: String?,
  val timestampMillis: Long,
  val pid: Int,
  /** One of the `ActivityManager.RunningAppProcessInfo.IMPORTANCE_*` constants. */
  val importance: Int = ActivityManager.RunningAppProcessInfo.IMPORTANCE_GONE,
  val openTrace: () -> InputStream? = { null },
  val isLowMemoryKillReportSupported: Boolean = true
) {
  /**
   * Identity for in-pass dedup: marks a record consumed once it's matched to a
   * crash file, so the same death isn't also emitted as its own bare report.
   */
  val key: String
    get() = "$timestampMillis:$pid:$reason"

  /**
   * Crashes: managed (`REASON_CRASH`), native (`REASON_CRASH_NATIVE`), and signal
   * kills (`REASON_SIGNALED`, e.g. a SIGSEGV the OS records as a bare signal
   * rather than a native crash). Also ANRs and low-memory kills. Every other
   * reason, such as a user-requested stop, is ignored.
   */
  val isReported: Boolean
    get() = reason == ApplicationExitInfo.REASON_CRASH ||
      reason == ApplicationExitInfo.REASON_CRASH_NATIVE ||
      reason == ApplicationExitInfo.REASON_SIGNALED ||
      exitKind != null

  private val exitKind: ExitKind?
    get() = when (reason) {
      ApplicationExitInfo.REASON_ANR -> ExitKind.ANR
      ApplicationExitInfo.REASON_LOW_MEMORY -> ExitKind.LOW_MEMORY
      else -> null
    }

  // A device that does not report `REASON_LOW_MEMORY` records a low-memory kill as `SIGKILL`.
  val mayBeUnreportedLowMemoryKill: Boolean
    get() = reason == ApplicationExitInfo.REASON_SIGNALED && status == SIGKILL && !isLowMemoryKillReportSupported

  /** The main thread's frames from the ANR thread dump. Null for other reasons or when the dump is unreadable. */
  private fun anrMainThreadFrames(): List<String>? {
    if (reason != ApplicationExitInfo.REASON_ANR) {
      return null
    }
    return runCatching { openTrace()?.use(AnrTrace::mainThreadFrames) }.getOrNull()
  }

  /**
   * Whether this record describes the same death as a pending JVM crash file:
   * the same pid within a narrow time window.
   */
  fun matches(file: PendingJvmCrash): Boolean =
    pid == file.pid && abs(timestampMillis - file.crashedAtMillis) <= PID_TIME_WINDOW_MS

  fun toCrashReport(ingestedAt: String, appVersion: String): CrashReport {
    val crashTimestamp = TimeUtils.millisToTimestamp(timestampMillis)
    return CrashReport(
      // `status` carries the killing signal for native and signal-based deaths;
      // for a managed (`REASON_CRASH`) death it's an exit code, not a signal.
      signal = if (reason == ApplicationExitInfo.REASON_CRASH_NATIVE ||
        reason == ApplicationExitInfo.REASON_SIGNALED
      ) {
        status
      } else {
        null
      },
      // A low-memory kill can come with an empty description.
      terminationReason = description?.ifEmpty { null },
      callStackTree = anrMainThreadFrames()?.let(CallStackTreeBuilder::fromSymbols),
      appVersion = appVersion,
      timestampBegin = crashTimestamp,
      ingestedAt = ingestedAt,
      exitKind = exitKind,
      isForeground = exitKind?.let {
        importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND ||
          importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
      }
    )
  }

  companion object {
    private const val PID_TIME_WINDOW_MS = 1 * 60 * 1000L // 1 minute
    private const val SIGKILL = 9
  }
}

/**
 * Abstraction over `ActivityManager.getHistoricalProcessExitReasons` so
 * `CrashReportProcessor` can be unit-tested with canned records: production uses
 * `ExitInfoProviderImpl`, tests pass a lambda returning fixture `ExitRecord`s.
 */
internal fun interface ExitInfoProvider {
  fun getExitRecords(): List<ExitRecord>
}

/**
 * Decouples `CrashReportProcessor` from the API-30 framework type
 * so its logic runs and tests on every SDK level.
 */
internal class ExitInfoProviderImpl(private val context: Context) : ExitInfoProvider {
  override fun getExitRecords(): List<ExitRecord> = runCatching { readExitRecords() }.getOrElse { emptyList() }

  /** Like `getExitRecords`, but throws when the system cannot list the records. */
  fun readExitRecords(): List<ExitRecord> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
      return emptyList()
    }
    return queryExitRecords()
  }

  @RequiresApi(Build.VERSION_CODES.R)
  private fun queryExitRecords(): List<ExitRecord> {
    val activityManager = context.getSystemService(ActivityManager::class.java) ?: return emptyList()
    val processName = Application.getProcessName()
    val isLowMemoryKillReportSupported = ActivityManager.isLowMemoryKillReportSupported()
    return activityManager
      .getHistoricalProcessExitReasons(context.packageName, NO_PID_FILTER, NO_MAX)
      .filter { it.processName == processName }
      .map { info ->
        ExitRecord(
          reason = info.reason,
          status = info.status,
          description = info.description,
          timestampMillis = info.timestamp,
          pid = info.pid,
          importance = info.importance,
          openTrace = { info.traceInputStream },
          isLowMemoryKillReportSupported = isLowMemoryKillReportSupported
        )
      }
  }

  companion object {
    private const val NO_PID_FILTER = 0
    private const val NO_MAX = 0
  }
}
