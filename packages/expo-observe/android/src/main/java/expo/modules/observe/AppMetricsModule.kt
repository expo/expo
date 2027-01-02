package expo.modules.observe

import android.content.Context
import android.util.Log
import expo.modules.interfaces.constants.ConstantsInterface
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.Enumerable
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.observe.logevents.LogEventOptions
import expo.modules.observe.networkrequests.NetworkRequestObserverObject
import expo.modules.observe.shared.AppMetadata
import expo.modules.observe.shared.AppMetadataProvider
import expo.modules.observe.shared.AppMetricsPreferences
import expo.modules.observe.shared.GlobalAttributes
import expo.modules.observe.shared.ObserveConsent
import expo.modules.observe.shared.TAG
import expo.modules.observe.shared.appstartup.AppStartupManager
import expo.modules.observe.shared.crashreporting.CrashFileReader
import expo.modules.observe.shared.crashreporting.CrashReportProcessor
import expo.modules.observe.shared.crashreporting.ExitInfoProviderImpl
import expo.modules.observe.shared.crashreporting.JvmCrashHandler
import expo.modules.observe.shared.crashreporting.PreferencesLastProcessedExitStore
import expo.modules.observe.shared.crashreporting.attributeAndStoreCrashReport
import expo.modules.observe.shared.deleteStoredData
import expo.modules.observe.shared.jserrors.ErrorReport
import expo.modules.observe.shared.jserrors.ErrorSource
import expo.modules.observe.shared.jserrors.IntegrationReports
import expo.modules.observe.shared.jserrors.PendingErrorStore
import expo.modules.observe.shared.jserrors.toLogRecord
import expo.modules.observe.shared.logevents.FeedbackReport
import expo.modules.observe.shared.logevents.FeedbackScale
import expo.modules.observe.shared.logevents.MAX_EVENT_NAME_LENGTH
import expo.modules.observe.shared.logevents.RESERVED_EVENT_NAME_PREFIX
import expo.modules.observe.shared.logevents.Severity
import expo.modules.observe.shared.logevents.longTaskLogRecord
import expo.modules.observe.shared.logevents.sanitizeLogEventAttributes
import expo.modules.observe.shared.logevents.validateDisplayName
import expo.modules.observe.shared.logevents.validateEventBody
import expo.modules.observe.shared.logevents.validateEventName
import expo.modules.observe.shared.logevents.withDisplayNameAttribute
import expo.modules.observe.shared.memory.MemoryMetricsManager
import expo.modules.observe.shared.memory.MemoryUsageSnapshot
import expo.modules.observe.shared.networkrequests.NetworkRequestFilter
import expo.modules.observe.shared.networkrequests.NetworkRequestFilterRule
import expo.modules.observe.shared.networkrequests.NetworkRequestMonitor
import expo.modules.observe.shared.networkrequests.NetworkRequestPersistence
import expo.modules.observe.shared.networkrequests.NetworkTracesConfiguration
import expo.modules.observe.shared.spans.SpanHandle
import expo.modules.observe.shared.spans.SpanRecorder
import expo.modules.observe.shared.spans.SpanWriter
import expo.modules.observe.shared.storage.LogRecord
import expo.modules.observe.shared.storage.MetricsDatabase
import expo.modules.observe.shared.storage.SessionHandle
import expo.modules.observe.shared.storage.SessionManager
import expo.modules.observe.shared.storage.Span
import expo.modules.observe.shared.updates.UpdatesMonitoring
import expo.modules.observe.shared.updates.UpdatesStateEvent
import expo.modules.observe.shared.utils.JsonAny
import expo.modules.observe.shared.utils.TimeUtils
import expo.modules.observe.spans.SpanObject
import expo.modules.observe.storage.JsDebugSession
import expo.modules.observe.storage.JsLogRecord
import expo.modules.observe.storage.JsMetric
import expo.modules.observe.storage.SessionMetricInput
import expo.modules.observe.storage.SessionObject
import expo.modules.updatesinterface.UpdatesControllerRegistry
import expo.modules.updatesinterface.UpdatesStateChangeListener
import expo.modules.updatesinterface.UpdatesStateChangeSubscription
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class AppMetricsModule : Module(), UpdatesStateChangeListener {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  // TODO(@lukmccall): Consider using appContext.backgroundCoroutineScope instead
  // A revoke deletes the database while a fire-and-forget write can still run. Such a write logs
  // and drops instead of crashing the app.
  private val scope: CoroutineScope by lazy {
    CoroutineScope(
      appContext.modulesQueue.coroutineContext + CoroutineExceptionHandler { _, error ->
        Log.w(TAG, "[AppMetrics] Failed to store telemetry", error)
      }
    )
  }

  internal lateinit var memoryMetricsManager: MemoryMetricsManager
  internal lateinit var updatesMonitoring: UpdatesMonitoring
  private var subscription: UpdatesStateChangeSubscription? = null

  internal lateinit var sessionManager: SessionManager

  internal lateinit var mainSession: SessionHandle

  // Created once with the session, so `getMainSession` returns the same JS object every time.
  private lateinit var mainSessionObject: SessionObject

  /**
   * The span producer installed on the monitor in `OnCreate`, kept so `setNetworkTracesConfig`
   * can apply a new recording policy to the live instance and `OnDestroy` can uninstall it
   * when the module is torn down (a JS reload).
   */
  private var networkRequestPersistence: NetworkRequestPersistence? = null

  // Lazy-initialized metadata - created once when first needed
  /** The shared sink every span producer writes completed rows through. Set in `OnCreate`. */
  private lateinit var spanWriter: SpanWriter

  private val metadata: AppMetadata? by lazy {
    val constants = appContext.service<ConstantsInterface>()?.constants
    val manifest = constants?.get("manifest") as? String ?: run {
      Log.d(TAG, "Manifest is missing or is not a String in ConstantsInterface")
      null
    }
    AppMetadataProvider.getAppMetadata(manifest, context)
  }

  override fun definition() =
    ModuleDefinition {
      Name("ExpoAppMetrics")

      Function("markFirstRender") {
        AppStartupManager.markFirstRender()
      }

      Function("markInteractive") { attributes: MetricAttributes? ->
        AppStartupManager.markInteractive(context, attributes?.routeName, attributes?.params)

        scope.launch {
          saveStartupMetrics()
        }
      }

      // TODO(@ubax): move `logEvent` onto the Session shared object so logs are recorded via a
      // session handle (like `addMetric`), instead of writing to `mainSession` directly here.
      Function("logEvent") { name: String, options: LogEventOptions? ->
        if (!ObserveConsent.isGranted) {
          return@Function
        }
        val validatedName = validateEventName(name) ?: return@Function
        val validatedBody = validateEventBody(options?.body)
        val sanitized = sanitizeLogEventAttributes(options?.attributes)
        val attributes = withDisplayNameAttribute(
          sanitized.attributes,
          validateDisplayName(options?.displayName)
        )
        val severity = options?.severity?.toSeverity() ?: Severity.INFO
        val record = LogRecord(
          sessionId = mainSession.sessionId,
          timestamp = TimeUtils.getCurrentTimestampInISOFormat(),
          name = validatedName,
          body = validatedBody,
          severity = severity.rawValue,
          attributes = attributes?.let { JsonAny.encodeMapToJsonString(it) },
          droppedAttributesCount = sanitized.droppedCount
        )

        scope.launch {
          // Attach any pending startup metrics first so the session has them
          // alongside whatever's being logged. The session row itself is
          // already persisted eagerly in `OnCreate`, so this is purely about
          // ordering startup-metric writes ahead of caller-driven log events.
          saveStartupMetrics()
          // Globals merge happens inside `sessionManager.addLogs` so every
          // persistence path picks them up. The session waits for its row
          // before inserting.
          mainSession.addLogs(listOf(record))
        }
      }

      Function("setGlobalAttributes") { attributes: Map<String, Any?>? ->
        GlobalAttributes.set(attributes)
      }

      Function("startSpan") { name: String, options: StartSpanOptions?, parent: SpanObject? ->
        val onEndOfValidSpan = spanWriter.onEndOfNewSpan()
        val validatedName = validatedSpanName(name)
        val recorder = SpanRecorder(
          name = validatedName ?: name,
          sessionId = mainSession.sessionId,
          parentTraceId = parent?.handle?.recorder?.traceId,
          parentSpanId = parent?.handle?.recorder?.spanId,
          attributes = options?.attributes,
          startTimestampMs = resolvedTimestamp(options?.startTime, "startTime")
        )
        // A span with an invalid name still works for the caller, including as a parent, but it
        // is never written.
        val onEnd: (Span) -> Unit = if (validatedName != null) {
          onEndOfValidSpan
        } else {
          { _ -> }
        }
        SpanObject(SpanHandle(recorder = recorder, onEnd = onEnd))
      }

      Function("recordSpan") { name: String, options: RecordSpanOptions, parent: SpanObject? ->
        val validatedName = validatedSpanName(name) ?: return@Function
        val (startTime, endTime) = recordedSpanWindow(options.startTime, options.endTime) ?: return@Function
        // One code path with `startSpan`: an ephemeral recorder validates the attributes and
        // produces the same write-once row shape.
        val recorder = SpanRecorder(
          name = validatedName,
          sessionId = mainSession.sessionId,
          parentTraceId = parent?.handle?.recorder?.traceId,
          parentSpanId = parent?.handle?.recorder?.spanId,
          attributes = options.attributes,
          startTimestampMs = startTime,
          attributeSource = "recordSpan"
        )
        recorder.end(statusCode = null, statusMessage = null, endTimestampMs = endTime)?.let {
          spanWriter.write(it)
        }
      }

      Class("Span", SpanObject::class) {
        Constructor { ->
          throw SpanConstructorUnavailableException()
        }

        Property("traceId") { span: SpanObject -> span.handle.recorder.traceId }
        Property("spanId") { span: SpanObject -> span.handle.recorder.spanId }

        Function("setAttributes") { span: SpanObject, attributes: Map<String, Any?> ->
          span.handle.recorder.setAttributes(attributes)
        }

        Function("addEvent") { span: SpanObject, name: String, options: SpanEventOptions? ->
          span.handle.recorder.addEvent(
            name = name,
            attributes = options?.attributes,
            timeMs = resolvedTimestamp(options?.time, "time")
          )
        }

        Function("end") { span: SpanObject, options: SpanEndOptions? ->
          span.handle.end(
            statusCode = spanStatusCode(options?.status),
            statusMessage = options?.message,
            endTimestampMs = resolvedTimestamp(options?.endTime, "endTime")
          )
        }
      }

      Function("setNetworkTracesConfig") { config: NetworkTracesConfigParam ->
        val configuration = NetworkTracesConfiguration(
          enabled = config.enabled,
          filter = config.filter?.map { it.toRule() }
        )
        // Persisted before the hop, so a configure racing startup is either read from
        // preferences by the installing producer or applied to the live one below.
        AppMetricsPreferences.setNetworkTracesConfiguration(context, configuration)
        scope.launch {
          // `modulesQueue` is a single thread fed from the JS thread, so rapid calls land in
          // order. iOS re-reads instead, because its actor hops carry no such guarantee.
          networkRequestPersistence?.setConfiguration(configuration)
        }
      }

      OnCreate {
        if (!ObserveConsent.isLoaded) {
          Log.w(
            TAG,
            "[AppMetrics] The Observe consent was not loaded, so Observe stays inactive. Call " +
              "`ApplicationLifecycleDispatcher.onApplicationCreate(this)` in `Application.onCreate`."
          )
        }
        sessionManager = SessionManager(context)

        // The main session starts at the first startup metric's timestamp (the
        // earliest moment we have a record of), falling back to now when none
        // have been collected yet.
        val appSessionStartTimestamp =
          AppStartupManager.metrics.firstOrNull()?.timestamp ?: TimeUtils.getCurrentTimestampInISOFormat()

        mainSession = SessionHandle(
          sessionManager = sessionManager,
          scope = scope,
          type = "main",
          customStartTimestamp = appSessionStartTimestamp,
          metadata = metadata
        )
        mainSessionObject = SessionObject(mainSession, appContext.runtime)

        JvmCrashHandler.currentSessionId = mainSession.sessionId

        // Integrations that started before this session report to it from now on, and the records
        // they made before are written now.
        IntegrationReports.attach(mainSession.sessionId) { records ->
          scope.launch {
            mainSession.addLogs(records)
          }
        }

        spanWriter = SpanWriter(
          database = MetricsDatabase.getDatabase(context),
          scope = scope
        ) {
          mainSession.awaitSessionPersisted()
        }

        // Persist the session row eagerly so it's visible to readers
        // (`getMainSession`, …) as soon as possible. Idempotent:
        // a racing write triggers (and joins) the same single start job.
        scope.launch {
          mainSession.awaitSessionPersisted()
          // From here on every completed request is written to the `spans` table, attributed to
          // the main session. The await above keeps the FK satisfied for every span insert;
          // installation also drains requests buffered since process start.
          val persistence = NetworkRequestPersistence(
            writer = spanWriter,
            // Read here rather than left to the constructor default: recording is opt-in, so
            // without the persisted policy every span before the first `configure` is dropped.
            initialConfiguration = AppMetricsPreferences.getNetworkTracesConfiguration(context),
            sessionId = mainSession.sessionId
          )
          networkRequestPersistence = persistence
          NetworkRequestMonitor.shared.installPersistence(persistence)
        }

        // Sweep sessions orphaned by a previous process. The cutoff equals this
        // session's start and the comparison is strict (`<`), so this session
        // survives while older ones are swept — order vs the INSERT doesn't
        // matter. Relies on `<`, not `<=` (see SessionManagerTest).
        scope.launch { sessionManager.deactivateAllSessionsBefore(appSessionStartTimestamp) }

        // Turn the previous process's death evidence (pending JVM crash files,
        // OS exit records) into stored crash reports.
        // The processor builds the reports; `attributeAndStoreCrashReport` owns
        // the session attribution and storage.
        scope.launch {
          // The exit records are filtered by process name, but the crash cutoff comes from the
          // main process, so a secondary process could report crashes from before consent.
          if (!ObserveConsent.isMainProcess(context)) {
            Log.w(
              TAG,
              "[AppMetrics] React Native runs in a secondary process, so Observe does not report " +
                "crashes from this process. Run React Native in the main process to get crash reports."
            )
            return@launch
          }
          if (!ObserveConsent.isGranted) {
            return@launch
          }
          CrashReportProcessor(
            crashFileReader = CrashFileReader.forContext(context),
            exitInfoProvider = ExitInfoProviderImpl(context),
            lastProcessedExitStore = PreferencesLastProcessedExitStore(context),
            appVersion = metadata?.appVersion
          ) { sessionId, pid, report, logDetails ->
            attributeAndStoreCrashReport(
              sessionManager = sessionManager,
              sessionId = sessionId,
              currentSessionId = mainSession.sessionId,
              pid = pid,
              report = report,
              logDetails = logDetails,
              metadata = metadata
            )
          }.process()
        }

        memoryMetricsManager = MemoryMetricsManager(
          context = context,
          sessionManager = sessionManager
        )
        updatesMonitoring = UpdatesMonitoring(session = mainSession)
        updatesMonitoring.patchAppInfoIfNeeded(metadata)
        UpdatesControllerRegistry.controller?.get()?.let { controller ->
          subscription = controller.subscribeToUpdatesStateChanges(this@AppMetricsModule)
        }

        // Ingest the errors that a previous launch wrote to disk before terminating. Each is
        // attributed to the session it was captured in (recorded in the file), not the new session.
        // An integration error written before its session started has no session in the file, so
        // the session of its process is found or created, as for a crash.
        // A session that never reached disk (crash before its row was inserted) makes the insert fail;
        // we swallow it and move on.
        // TODO(@ubax): move this drain and other resource-intensive startup work off the launch path
        // (e.g. into `markInteractive` or a background dispatch) so it doesn't affect startup time.
        scope.launch {
          if (!ObserveConsent.isGranted) {
            return@launch
          }
          val processStartTimestamp = TimeUtils.getProcessStartWallClockTimestamp()
          PendingErrorStore.drain(context).forEach { pendingError ->
            runCatching {
              val sessionId = pendingError.sessionId
              val processId = pendingError.processId
              if (sessionId != null) {
                sessionManager.addLogs(listOf(pendingError.toLogRecord(sessionId)), sessionId = sessionId)
              } else if (pendingError.isFromCurrentProcess(processStartTimestamp)) {
                // This process wrote the error before this session attached, and it is still
                // alive, so the error belongs to the live session.
                mainSession.addLogs(listOf(pendingError.toLogRecord(mainSession.sessionId)))
              } else if (processId != null) {
                sessionManager.addLogForProcess(
                  processId = processId,
                  timestamp = pendingError.timestamp,
                  currentSessionId = mainSession.sessionId,
                  metadata = metadata,
                  log = pendingError::toLogRecord
                )
              }
            }
          }
        }
      }

      OnActivityEntersBackground {
        // A pause skews startup timings, so stop recording and save what was recorded before.
        AppStartupManager.stopRecording()
        scope.launch {
          saveStartupMetrics()
        }
      }

      OnActivityDestroys {
        subscription?.remove()
      }

      OnDestroy {
        // Stop persisting spans for this module's session. Without this, a JS reload leaves
        // the old instance on the process-wide monitor, writing rows attributed to the
        // torn-down session until the next OnCreate replaces it.
        networkRequestPersistence?.let { NetworkRequestMonitor.shared.uninstallPersistence(it) }
        // `modulesQueue` is cancelled immediately after this hook returns, so
        // run the UPDATE on the calling thread to make sure the end timestamp
        // is persisted before teardown. `stop` awaits the session-start job
        // first, so the INSERT lands before the UPDATE and the stamp doesn't
        // silently no-op on a missing row.
        IntegrationReports.detach(mainSession.sessionId)
        runBlocking {
          mainSession.stop()
        }
        // The session has ended; stop stamping it onto crashes. A crash after
        // this gets a new session rather than being misattributed
        if (JvmCrashHandler.currentSessionId == mainSession.sessionId) {
          JvmCrashHandler.currentSessionId = null
        }
      }

      // Debug-only: surfaces the inactive (ended) sessions for on-device
      // inspection (e.g. the ObserveTester app)
      AsyncFunction("getInactiveSessions") Coroutine { ->
        sessionManager.getInactiveSessions().map { JsDebugSession.fromSessionWithChildren(it) }
      }

      // Every stored crash report, newest first — attributed reports plus
      // orphans (startup crashes before the session existed, or native crashes
      // that couldn't be attributed). Orphans carry a null session id.
      AsyncFunction("getAllCrashReports") Coroutine { ->
        sessionManager.getAllCrashReports().mapNotNull { entity ->
          // `sessionId` lives on the DB row, not in the payload — merge it in so
          // callers can spot orphans (null session id).
          JsonAny.decodeJsonStringToMap(entity.payload)?.plus("sessionId" to entity.sessionId)
        }
      }

      AsyncFunction("takeMemoryUsageSnapshotAsync") Coroutine { sessionId: String? ->
        return@Coroutine JsMemoryUsageSnapshot.from(memoryMetricsManager.takeMemorySnapshot(sessionId))
      }

      AsyncFunction("clearStoredEntries") Coroutine { -> sessionManager.clearAllData() }

      AsyncFunction("addCustomMetricToSession") Coroutine { metric: JsMetric ->
        sessionManager.addMetrics(listOf(metric.toMetric()), sessionId = metric.sessionId)
      }

      // Records an unhandled JavaScript error captured by the JS-side `global.ErrorUtils` handler as
      // a log event. The JS layer owns capture (and chaining to the previous handler).
      //
      // A fatal error terminates the process right after this returns, so we can't let the async
      // coroutine write race the shutdown. We write it to disk synchronously here (no coroutine, no
      // database) and ingest it on the next launch. Non-fatal errors aren't racing termination, so
      // they go through the normal async log path.
      Function("reportError") { record: JsErrorReport ->
        if (!ObserveConsent.isGranted) {
          return@Function
        }
        val report = record.toErrorReport()
        if (report.isFatal) {
          PendingErrorStore.write(context, report.toPendingError(mainSession.sessionId))
        } else {
          val logRecord = report.toLogRecord(mainSession.sessionId)
          scope.launch {
            mainSession.addLogs(listOf(logRecord))
          }
        }
      }

      Function("reportLongTask") { durationMs: Double ->
        if (!ObserveConsent.isGranted) {
          return@Function
        }
        val record = longTaskLogRecord(mainSession.sessionId, durationMs)
        scope.launch {
          mainSession.addLogs(listOf(record))
        }
      }

      Function("reportFeedback") { report: JsFeedbackReport ->
        if (!ObserveConsent.isGranted) {
          return@Function
        }
        val record = report.toFeedbackReport().toLogRecord(mainSession.sessionId)
        scope.launch {
          mainSession.addLogs(listOf(record))
        }
      }

      Function("getMainSession") {
        mainSessionObject
      }

      // Android has no foreground-session tracking yet, so there's never a session to return.
      // Async to match the `Promise<Session | null>` JS contract.
      AsyncFunction("getForegroundSession") {
        null as SessionObject?
      }

      // The JS class name must be given: the default is the Kotlin class name.
      Class("NetworkRequestObserver", NetworkRequestObserverObject::class) {
        Constructor { filter: JsNetworkRequestFilter? ->
          NetworkRequestObserverObject(appContext, filter?.toFilter())
        }

        Function("setFilter") { ref: NetworkRequestObserverObject, filter: JsNetworkRequestFilter? ->
          ref.observer.setFilter(filter?.toFilter())
        }
      }

      Class("Session", SessionObject::class) {
        // TODO(@ubax): Allow for user session creation from JS
        Constructor { ->
          throw CodedException(
            "Session objects can't be created from JavaScript because sessions are opened and managed natively. " +
              "Get one from AppMetrics.getMainSession() or AppMetrics.getForegroundSession() instead."
          )
        }

        Property("id") { ref: SessionObject -> ref.session.sessionId }
        Property("type") { ref: SessionObject -> ref.session.type }
        Property("startDate") { ref: SessionObject -> ref.session.startDate }

        AsyncFunction("isActive") Coroutine { ref: SessionObject -> ref.session.isActive() }
        AsyncFunction("getEndDate") Coroutine { ref: SessionObject -> ref.session.getEndDate() }

        AsyncFunction("getMetrics") Coroutine { ref: SessionObject ->
          ref.session.getMetrics().map { JsMetric.fromMetric(it) }
        }

        AsyncFunction("getLogs") Coroutine { ref: SessionObject ->
          ref.session.getLogs().map { JsLogRecord.fromLogRecord(it) }
        }

        AsyncFunction("addMetric") Coroutine { ref: SessionObject, metric: SessionMetricInput ->
          ref.session.addMetrics(listOf(metric.toMetric(ref.session.sessionId)))
        }
      }
    }

  fun setEnvironment(environment: String) {
    AppMetricsPreferences.setEnvironment(context, environment)
    scope.launch {
      sessionManager.updateEnvironmentForActiveSessions(environment)
    }
  }

  /**
   * Applies a consent change from `Observe.setConsent`. Changes run one at a time. A revoke runs
   * `afterRevoke` after the gate closes, before the next change starts.
   */
  suspend fun setConsent(granted: Boolean, afterRevoke: suspend () -> Unit = {}) =
    consentMutex.withLock {
      val update = ObserveConsent.update(context, granted)
      try {
        if (update.changed && granted) {
          // The launch insert did nothing without consent, so the session row is inserted now.
          mainSession.awaitSessionPersisted()
          sessionManager.startSessionWithIdAt(mainSession.sessionId, mainSession.startDate, metadata)
          saveStartupMetrics()
        } else if (!granted) {
          try {
            if (update.changed) {
              deleteStoredData(context)
            }
          } finally {
            afterRevoke()
          }
        }
      } catch (e: Exception) {
        // A failed save matters more to the caller than a failed cleanup.
        if (update.isSaved || e is CancellationException) {
          throw e
        }
        throw ConsentNotSavedException(granted).apply { addSuppressed(e) }
      }
      if (!update.isSaved) {
        throw ConsentNotSavedException(granted)
      }
    }

  private val consentMutex = Mutex()

  override fun updatesStateDidChange(event: Map<String, Any>) {
    if (UpdatesStateEvent.fromMap(event)?.type == UpdatesStateEvent.EventType.DownloadCompleteWithUpdate) {
      updateDownload(subscription)?.let { download ->
        val metric = updatesMonitoring.downloadTimeMetric(download)
        scope.launch {
          // Attach any pending startup metrics first so the download-time
          // metric lands alongside them. The session waits for its row before
          // inserting.
          saveStartupMetrics()
          mainSession.addMetrics(listOf(metric))
        }
      }
    }
  }

  // Persists the startup metrics recorded since the last save. The lock makes a concurrent
  // caller wait for an in-flight save, so its own write still lands after the startup metrics.
  // The session waits for its row before inserting.
  private suspend fun saveStartupMetrics() =
    saveStartupMetricsMutex.withLock {
      // Without consent the startup metrics stay in memory.
      if (!ObserveConsent.isGranted) {
        return@withLock
      }
      val metrics = AppStartupManager.takeUnsavedMetrics()
      if (metrics.isNotEmpty()) {
        mainSession.addMetrics(metrics)
      }
    }

  private val saveStartupMetricsMutex = Mutex()
}

@OptimizedRecord
internal data class MetricAttributes(
  @Field val routeName: String? = null,
  @Field val params: Map<String, Any>? = null
) : Record

/**
 * Payload of `setNetworkTracesConfig`: the normalized `networkTraces` setting pushed down by
 * `Observe.configure`.
 */
@OptimizedRecord
internal data class NetworkTracesConfigParam(
  @Field val enabled: Boolean = true,
  @Field val filter: List<JsNetworkRequestFilterRule>? = null
) : Record

@OptimizedRecord
internal data class JsNetworkRequestFilterRule(
  @Field val exclude: Boolean = false,
  @Field val filters: List<JsNetworkRequestFilterConfig> = emptyList()
) : Record {
  fun toRule() = NetworkRequestFilterRule(exclude = exclude, filters = filters.map { it.toFilter() })
}

/**
 * The filter of `NetworkRequestObserver`. It has only the fields that the observer uses, so it
 * ignores the other `NetworkRequestFilter` fields instead of failing to convert them.
 */
@OptimizedRecord
internal data class JsNetworkRequestFilter(
  @Field val hosts: List<String>? = null,
  @Field val methods: List<String>? = null
) : Record {
  fun toFilter() = NetworkRequestFilter(hosts = hosts, methods = methods)
}

@OptimizedRecord
internal data class JsNetworkRequestFilterConfig(
  @Field val hosts: List<String>? = null,
  @Field val methods: List<String>? = null,
  @Field val failed: Boolean? = null,
  @Field val statusCodes: List<JsStatusCodeRange>? = null,
  @Field val slowerThanMs: Double? = null,
  @Field val not: JsNetworkRequestFilterConfig? = null
) : Record {
  fun toFilter(): NetworkRequestFilter = NetworkRequestFilter(
    hosts = hosts,
    methods = methods,
    failed = failed,
    statusCodes = statusCodes?.map { it.min..it.max },
    slowerThanMs = slowerThanMs,
    not = not?.toFilter()
  )
}

@OptimizedRecord
internal data class JsStatusCodeRange(
  @Field val min: Int = 0,
  @Field val max: Int = 0
) : Record

@OptimizedRecord
internal data class JsErrorReport(
  @Field val source: JsErrorSource = JsErrorSource.GLOBAL,
  @Field val type: String? = null,
  @Field val message: String = "",
  @Field val stacktrace: String? = null,
  @Field val componentStack: String? = null,
  @Field val isFatal: Boolean = false,
  @Field val attributes: Map<String, Any?>? = null
) : Record {
  fun toErrorReport() = ErrorReport(
    source = ErrorSource.valueOf(source.name),
    type = type,
    message = message,
    stacktrace = stacktrace,
    componentStack = componentStack,
    isFatal = isFatal,
    attributes = attributes
  )
}

// JS twin of `ErrorSource`, for the same reason as `JsSeverity`.
internal enum class JsErrorSource(val rawValue: String) : Enumerable {
  GLOBAL("global"),
  ERROR_BOUNDARY("errorBoundary"),
  REPORTED_BY_USER("reportedByUser"),
  INTEGRATION("integration")
}

@OptimizedRecord
internal data class JsFeedbackReport(
  @Field val id: String = "",
  @Field val message: String? = null,
  @Field val rating: Long? = null,
  @Field val scale: JsFeedbackScale? = null,
  @Field val attributes: Map<String, Any?>? = null
) : Record {
  fun toFeedbackReport() = FeedbackReport(
    id = id,
    message = message,
    rating = rating,
    scale = scale?.let { FeedbackScale(min = it.min, max = it.max) },
    attributes = attributes
  )
}

@OptimizedRecord
internal data class JsFeedbackScale(
  @Field val min: Long = 0,
  @Field val max: Long = 0
) : Record

@OptimizedRecord
internal data class JsMemoryUsageSnapshot(
  @Field val physical: Long,
  @Field val available: Long,
  @Field val javaHeap: Long
) : Record {
  companion object {
    fun from(snapshot: MemoryUsageSnapshot) =
      JsMemoryUsageSnapshot(physical = snapshot.physical, available = snapshot.available, javaHeap = snapshot.javaHeap)
  }
}

@OptimizedRecord
internal data class StartSpanOptions(
  @Field val attributes: Map<String, Any?>? = null,
  /** Unix-epoch milliseconds overriding "now" as the span start. */
  @Field val startTime: Double? = null
) : Record

@OptimizedRecord
internal data class SpanEventOptions(
  @Field val attributes: Map<String, Any?>? = null,
  /** Unix-epoch milliseconds overriding "now" as the event time. */
  @Field val time: Double? = null
) : Record

@OptimizedRecord
internal data class SpanEndOptions(
  /**
   * `"ok"` or `"error"`. Omitted means UNSET, per the conventions; any other value warns and
   * also means UNSET.
   */
  @Field val status: String? = null,
  @Field val message: String? = null,
  /** Unix-epoch milliseconds overriding "now" as the span end. */
  @Field val endTime: Double? = null
) : Record

@OptimizedRecord
internal data class RecordSpanOptions(
  @Field val startTime: Double? = null,
  @Field val endTime: Double? = null,
  @Field val attributes: Map<String, Any?>? = null
) : Record

/**
 * The earliest timestamp accepted from JavaScript, 2001-09-09T01:46:40Z. A smaller value almost
 * always comes from the wrong clock or is in the wrong unit: `performance.now()` measures uptime,
 * and a timestamp in seconds is 1000 times too small.
 */
internal const val MIN_TIMESTAMP_MS = 1_000_000_000_000L

/**
 * How far past the current time a timestamp from JavaScript may be. A later value almost always
 * is in the wrong unit, such as microseconds.
 */
internal const val MAX_TIMESTAMP_AHEAD_MS = 24 * 60 * 60 * 1_000L

/**
 * Resolves a caller-supplied timestamp, falling back to now when it is missing or unusable.
 *
 * An unusable value warns rather than passing silently: substituting now would otherwise record
 * a plausible-looking span whose window the caller never chose.
 */
internal fun resolvedTimestamp(value: Double?, field: String): Long {
  if (value == null) {
    return TimeUtils.getWallClockMillis()
  }
  return unixMilliseconds(value) ?: run {
    Log.w(
      TAG,
      "[AppMetrics] Ignoring `$field`: $value is not a unix-epoch timestamp in milliseconds. " +
        "Values from `performance.now()` and timestamps in seconds or microseconds are common " +
        "causes. Using the current time instead; pass a value from `Date.now()`."
    )
    TimeUtils.getWallClockMillis()
  }
}

/**
 * Converts a required `recordSpan` timestamp. Returns null and warns when it is missing or
 * unusable, so the caller drops the span.
 */
internal fun requiredTimestamp(value: Double?, field: String): Long? {
  if (value == null) {
    Log.w(
      TAG,
      "[AppMetrics] recordSpan received no `$field`, so the span is not recorded. It needs both " +
        "startTime and endTime (unix-epoch milliseconds) because it records an already-measured " +
        "operation. To time an operation as it runs, use startSpan() and end() instead."
    )
    return null
  }
  return unixMilliseconds(value) ?: run {
    Log.w(
      TAG,
      "[AppMetrics] recordSpan received $value as `$field`, which is not a unix-epoch timestamp " +
        "in milliseconds, so the span is not recorded. Values from `performance.now()` and " +
        "timestamps in seconds or microseconds are common causes. Pass a value from `Date.now()`."
    )
    null
  }
}

/**
 * Unix-epoch milliseconds from a JS number, or null when the value can't be one: NaN, infinity,
 * a value before [MIN_TIMESTAMP_MS], or one more than [MAX_TIMESTAMP_AHEAD_MS] after [nowMs].
 */
internal fun unixMilliseconds(value: Double, nowMs: Long = TimeUtils.getWallClockMillis()): Long? {
  // `toLong()` saturates: NaN becomes 0 and a value past the `Long` range becomes its bound, so
  // every value outside the accepted window is rejected before converting.
  if (!value.isFinite()) {
    return null
  }
  if (value < MIN_TIMESTAMP_MS || value > nowMs + MAX_TIMESTAMP_AHEAD_MS) {
    return null
  }
  return value.toLong()
}

/**
 * The measured window of a `recordSpan` call. Returns null and warns when a time is missing or
 * unusable, or when the window ends before it starts, so the caller drops the span.
 */
internal fun recordedSpanWindow(startTime: Double?, endTime: Double?): Pair<Long, Long>? {
  val start = requiredTimestamp(startTime, "startTime") ?: return null
  val end = requiredTimestamp(endTime, "endTime") ?: return null
  if (end < start) {
    Log.w(
      TAG,
      "[AppMetrics] recordSpan received an endTime before its startTime, so the span is not " +
        "recorded. Check that both times come from `Date.now()` and are passed in the right order."
    )
    return null
  }
  return start to end
}

/**
 * Validates a caller-provided span name with the rules `validateEventName` applies to log events.
 * Returns null and warns when the name is invalid, so the caller doesn't record the span.
 */
internal fun validatedSpanName(name: String): String? {
  val trimmed = name.trim()
  if (trimmed.isEmpty()) {
    Log.w(
      TAG,
      "[AppMetrics] A span with an empty name is not recorded. Pass a short, stable identifier " +
        "for the operation being measured, like 'checkout' or 'image-decode'."
    )
    return null
  }
  if (trimmed.startsWith(RESERVED_EVENT_NAME_PREFIX)) {
    Log.w(
      TAG,
      "[AppMetrics] The span `$trimmed` is not recorded because the `expo.` prefix is reserved " +
        "for spans the SDK records, like network requests. Pick a name from your own namespace, " +
        "like 'checkout' or 'image-decode'."
    )
    return null
  }
  if (trimmed.length > MAX_EVENT_NAME_LENGTH) {
    Log.w(
      TAG,
      "[AppMetrics] A span with a ${trimmed.length}-character name is not recorded because the " +
        "limit is $MAX_EVENT_NAME_LENGTH characters. Use a short, stable identifier and move the " +
        "variable details into attributes."
    )
    return null
  }
  return trimmed
}

/**
 * Maps the JS `status` option to the OTLP status code. `null` stays UNSET, and an unknown value
 * warns and stays UNSET too.
 */
internal fun spanStatusCode(status: String?): Int? = when (status) {
  null -> null
  "ok" -> Span.STATUS_OK
  "error" -> Span.STATUS_ERROR
  else -> {
    Log.w(
      TAG,
      "[AppMetrics] Ignoring the span status '$status', so the span ends with an unset status. " +
        "Pass 'error' for a failed operation, 'ok' to explicitly mark success, or omit the status."
    )
    null
  }
}

private class SpanConstructorUnavailableException : CodedException(
  "Span objects can't be constructed directly because a span's identity and session " +
    "attribution are assigned natively at start time. Get one from AppMetrics.startSpan() instead."
)

private class ConsentNotSavedException(granted: Boolean) : CodedException(
  if (granted) {
    "Observe could not save the consent value 'granted' on the device, so collection did not start. " +
      "The device storage may be full or unavailable. Free storage and call setConsent('granted') again."
  } else {
    "Observe could not save the consent value 'not-granted' on the device. Collection stopped and " +
      "the stored data was deleted, but the next launch may read the earlier value. The device " +
      "storage may be full or unavailable. Free storage and call setConsent('not-granted') again."
  }
)
