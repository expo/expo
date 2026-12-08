package expo.modules.observe.shared.crashreporting

import expo.modules.observe.shared.logevents.Severity
import expo.modules.observe.shared.logevents.truncateToMaxLength
import expo.modules.observe.shared.storage.LogRecord
import expo.modules.observe.shared.utils.JsonAny
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

internal const val NATIVE_EXCEPTION_LOG_NAME = "native.exception"
internal const val LOW_MEMORY_KILL_LOG_NAME = "native.low_memory_kill"

@Serializable
internal data class CrashReport(
  /** Unix signal number (e.g. SIGSEGV = 11), from `ApplicationExitInfo.getStatus()` for native crashes. */
  val signal: Int? = null,
  /** Human-readable description of the termination, from `ApplicationExitInfo.getDescription()`. */
  val terminationReason: String? = null,
  /** Exception summary. */
  val exceptionReason: String? = null,
  /** Call stack of the crashing thread. */
  val callStackTree: CallStackTree? = null,
  /** App version at the time of the crash. */
  val appVersion: String,
  /**
   * The exact crash moment. iOS reports a diagnostic window (`timestampBegin`..`timestampEnd`);
   * Android knows the precise instant, so it emits only the start and the cross-platform
   * `timestampEnd` is resolved from it in JS.
   */
  val timestampBegin: String,
  /**
   * When this device processed the crash and constructed the report — the next
   * launch after the crash, not the crash moment itself.
   */
  val ingestedAt: String,
  /** Set when the system killed the app for a reason other than a crash. */
  val exitKind: ExitKind? = null,
  /** Whether the app was in the foreground or visible when it died. Set when the OS exit record is available. */
  val isForeground: Boolean? = null
) {
  fun toLogRecord(sessionId: String, details: CrashLogDetails = CrashLogDetails()): LogRecord {
    val attributes = buildMap<String, Any?> {
      put("exception.type", exceptionType(details))
      put("exception.message", exceptionMessage)
      put("exception.stacktrace", renderStacktrace(details.stackFrames))
      put("expo.error.source", exitKind?.errorSource ?: "nativeCrash")
      put("expo.error.is_fatal", true)
      signal?.let {
        put("expo.crash.signal", signalName(it))
        put("expo.crash.signal_number", it)
      }
      terminationReason?.let { put("expo.crash.termination_reason", it) }
      isForeground?.let { put("expo.crash.is_foreground", it) }
      if (details.noLowMemoryKillSupport) {
        put("expo.crash.no_low_memory_kill_support", true)
      }
    }
    return LogRecord(
      sessionId = sessionId,
      timestamp = timestampBegin,
      name = NATIVE_EXCEPTION_LOG_NAME,
      severity = severity.rawValue,
      attributes = JsonAny.encodeMapToJsonString(attributes)
    )
  }

  // Android kills background apps to free memory as part of the normal process lifecycle, so this is not a crash.
  val isBackgroundLowMemoryKill: Boolean
    get() = exitKind == ExitKind.LOW_MEMORY && isForeground == false

  fun toLowMemoryKillLogRecord(sessionId: String): LogRecord =
    LogRecord(
      sessionId = sessionId,
      timestamp = timestampBegin,
      name = LOW_MEMORY_KILL_LOG_NAME,
      severity = Severity.WARN.rawValue
    )

  private fun exceptionType(details: CrashLogDetails): String {
    if (details.exceptionType != null) {
      return details.exceptionType
    }
    if (exitKind != null) {
      return exitKind.exceptionType
    }
    if (signal != null) {
      return signalName(signal)
    }
    return "NativeCrash"
  }

  private val exceptionMessage: String
    get() {
      if (terminationReason != null) {
        return terminationReason
      }
      if (exceptionReason != null) {
        return exceptionReason
      }
      if (exitKind != null) {
        return exitKind.defaultMessage
      }
      if (signal != null) {
        return signalName(signal)
      }
      return "Native crash"
    }

  // A system kill is not a crash in the app's code, so it gets a lower severity.
  private val severity: Severity
    get() = when {
      exitKind == null -> Severity.FATAL
      isForeground == true -> Severity.ERROR
      else -> Severity.WARN
    }

  private fun renderStacktrace(stackFrames: List<String>?): String? {
    val callStacks = callStackTree?.callStacks.orEmpty()
    val attributedStacks = callStacks.filter { it.threadAttributed == true }
    val selectedStacks = attributedStacks.ifEmpty { callStacks }
    val frames = stackFrames ?: selectedStacks
      .flatMap { it.callStackRootFrames.orEmpty() }
      .map { it.symbol ?: "<unknown>" }
    if (frames.isEmpty()) {
      return null
    }
    val rendered = buildList {
      addAll(frames.take(MAX_LOG_STACK_FRAMES))
      if (frames.size > MAX_LOG_STACK_FRAMES) {
        add("… +${frames.size - MAX_LOG_STACK_FRAMES} more frames")
      }
    }.joinToString("\n")
    return truncateToMaxLength(
      rendered,
      MAX_LOG_STACKTRACE_LENGTH,
      "Native crash stack trace exceeded the maximum length and was truncated."
    )
  }

  @Serializable
  data class CallStackTree(
    val callStacks: List<CallStack>? = null
  ) {
    @Serializable
    data class CallStack(
      val threadAttributed: Boolean? = null,
      val callStackRootFrames: List<Frame>? = null
    )

    @Serializable
    data class Frame(
      val symbol: String? = null
    )
  }

  fun encodeToJsonString(): String = json.encodeToString(this)

  companion object {
    private val json = Json {
      ignoreUnknownKeys = true
      explicitNulls = false
    }

    fun decodeFromJsonString(payload: String): CrashReport? =
      runCatching { json.decodeFromString<CrashReport>(payload) }.getOrNull()

    /**
     * Builds a report from a JVM throwable caught by the uncaught-exception handler.
     * `crashTimestamp` is the crash moment; `ingestedAt` is when the report was
     * assembled on the next launch.
     */
    fun fromThrowable(
      throwable: Throwable,
      crashTimestamp: String,
      ingestedAt: String,
      appVersion: String
    ): CrashReport =
      CrashReport(
        exceptionReason = composeMessage(throwable),
        callStackTree = CallStackTreeBuilder.fromStackTrace(throwable.stackTrace),
        appVersion = appVersion,
        timestampBegin = crashTimestamp,
        ingestedAt = ingestedAt
      )

    /**
     * `Throwable.toString()` plus the cause chain — the root cause is usually
     * the diagnostic that matters, and `toString()` alone drops it. Mirrors the
     * `Caused by:` lines of `printStackTrace`. Depth-capped defensively against
     * cyclic cause chains.
     */
    fun composeMessage(throwable: Throwable): String {
      val message = StringBuilder(throwable.toString())
      var cause = throwable.cause
      var depth = 0
      while (cause != null && depth < MAX_CAUSE_DEPTH) {
        message.append("\nCaused by: ").append(cause.toString())
        cause = cause.cause
        depth++
      }
      return message.toString()
    }

    private const val MAX_CAUSE_DEPTH = 5

    /** Kept in step with the iOS limit so the same crash isn't cut at a different depth. */
    private const val MAX_LOG_STACK_FRAMES = 50
    private const val MAX_LOG_STACKTRACE_LENGTH = 65_536

    private fun signalName(signal: Int): String =
      when (signal) {
        4 -> "SIGILL"
        5 -> "SIGTRAP"
        6 -> "SIGABRT"
        7 -> "SIGBUS"
        8 -> "SIGFPE"
        9 -> "SIGKILL"
        11 -> "SIGSEGV"
        15 -> "SIGTERM"
        else -> "SIG$signal"
      }
  }
}

/** Why the system killed the app, when it was not a crash. */
@Serializable
internal enum class ExitKind(val errorSource: String, val exceptionType: String, val defaultMessage: String) {
  @SerialName("anr")
  ANR("anr", "ApplicationNotResponding", "The app did not respond"),

  @SerialName("lowMemoryKill")
  LOW_MEMORY("lowMemoryKill", "LowMemoryKill", "The system killed the app to free memory")
}

internal data class CrashLogDetails(
  val exceptionType: String? = null,
  val stackFrames: List<String>? = null,
  val noLowMemoryKillSupport: Boolean = false
)
