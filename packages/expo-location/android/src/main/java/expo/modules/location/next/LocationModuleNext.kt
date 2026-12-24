package expo.modules.location.next

import android.content.Context
import android.hardware.SensorManager
import android.location.LocationManager
import android.os.Build
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.location.LocationServices
import expo.modules.interfaces.permissions.Permissions
import expo.modules.interfaces.taskManager.TaskManagerInterface
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.sharedobjects.SharedRef
import expo.modules.location.next.geocoding.GeocodeOptions
import expo.modules.location.next.geocoding.GeocodingQuery
import expo.modules.location.next.geocoding.InvalidCoordinatesException
import expo.modules.location.next.geocoding.geocode
import expo.modules.location.next.geocoding.ReverseGeocodeOptions
import expo.modules.location.next.geofencing.GeofencingHandle
import expo.modules.location.next.geofencing.GeofencingRegion
import expo.modules.location.next.locationForegroundService.BackgroundSessionOptions
import expo.modules.location.next.locationForegroundService.BackgroundSessionState
import expo.modules.location.next.locationForegroundService.LocationForegroundService
import expo.modules.location.next.locationForegroundService.ServicePromotionFailedException
import expo.modules.location.next.locationForegroundService.ServicePromotionResult
import expo.modules.location.next.locationForegroundService.ServicePromotionTimedOutException
import expo.modules.location.next.locationForegroundService.SessionState
import expo.modules.location.next.locationProviders.AndroidLocationProvider
import expo.modules.location.next.locationProviders.EnableLocationServicesResult
import expo.modules.location.next.locationProviders.FallbackLocationProvider
import expo.modules.location.next.locationProviders.GmsLocationProvider
import expo.modules.location.next.locationProviders.LocationProvider
import expo.modules.location.next.locationProviders.UpdatesSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import java.lang.ref.WeakReference
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.withTimeoutOrNull
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import expo.modules.kotlin.records.Record
import android.graphics.Color
import expo.modules.location.next.locationbutton.LocationButtonText
import expo.modules.location.next.locationbutton.LocationButtonView
import expo.modules.location.next.locationbutton.toTextType

private const val MISSING_NOTIFICATION_PERMISSION_WARNING =
  "[expo-location] Starting the location foreground service without the `android.permission.POST_NOTIFICATIONS` " +
    "permission. The service runs and location updates are not throttled, but its notification " +
    "does not appear in the notification drawer."
class TaskManagerNotFoundException : CodedException("TaskManager module not found")
class LocationServicesDisabledException :
  CodedException("Location services are disabled on this device. Call enableLocationServices() or turn them on in the system settings, then try again")

class LocationModuleNext : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val permissionsManager: Permissions
    get() = appContext.permissions ?: throw NoPermissionsModuleException()

  val watchSessions: MutableList<WeakReference<PausableWatchSession<*, *>>> = mutableListOf()
  val fusedLocationProviderInstance: SharedRef<LocationProvider> by lazy {
    val fusedLocationProvider = LocationServices.getFusedLocationProviderClient(context)

    val gmsLocationProvider = GmsLocationProvider(
      fusedLocationProvider,
      LocationServices.getSettingsClient(context),
      appContext.jsLogger
    ) { GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS }

    SharedRef(gmsLocationProvider)
  }

  val androidLocationProviderInstance: SharedRef<LocationProvider> by lazy {
    SharedRef(AndroidLocationProvider(context, appContext.jsLogger))
  }
  private val taskManager: TaskManagerInterface by lazy {
    appContext.legacyModule<TaskManagerInterface>()
      ?: throw TaskManagerNotFoundException()
  }
  lateinit var currentLocationProvider: LocationProvider

  lateinit var locationManager: LocationManager

  @Volatile
  private var locationServicesPrompt: CompletableDeferred<Boolean>? = null

  @Volatile
  var isForegrounded = false

  private fun shouldWatchersRun() = isForegrounded || LocationForegroundService.isBackgroundLocationUnthrottled()

  private fun updateWatchSessions() = synchronized(watchSessions) {
    watchSessions.removeIf { it.get() == null }
    val areUpdatesAllowed = shouldWatchersRun()
    for (session in watchSessions) {
      session.get()?.setUpdatesAllowed(areUpdatesAllowed)
    }
  }

  private fun <Parameters, Data : Record> registerWatch(parameters: Parameters, source: UpdatesSource<Parameters, Data>): PausableWatchSession<Parameters, Data> = synchronized(watchSessions) {
    val pausableSession = PausableWatchSession(parameters, source, shouldWatchersRun())
    watchSessions.add(WeakReference(pausableSession))
    return@synchronized pausableSession
  }

  private fun refreshHeadingReferencePosition() {
    if (!permissionsManager.hasForegroundPermissions() || headingReferenceJob?.isActive == true) {
      return
    }
    headingReferenceJob = appContext.backgroundCoroutineScope.launch {
      runCatching {
        currentLocationProvider.getPosition(HEADING_REFERENCE_FIX_OPTIONS).getOrThrow("getPosition")
      }.onSuccess { position ->
        headingDeclination = position.declination()
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("LocationModuleNext")

    OnCreate {
      currentLocationProvider = FallbackLocationProvider(
        listOf(fusedLocationProviderInstance.ref, androidLocationProviderInstance.ref)
      )
      locationManager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
      modulesStarted.incrementAndGet()
    }

    View(LocationButtonView::class) {
      Name("LocationButton")

      Events("onPermissionResult", "onError")

      Prop("text") { view: LocationButtonView, text: LocationButtonText? ->
        view.textType = text.toTextType()
      }

      Prop("backgroundColor") { view: LocationButtonView, color: Color? ->
        view.buttonBackgroundColor = color
      }

      Prop("tintColor") { view: LocationButtonView, color: Color? ->
        view.tintColor = color
      }

      Prop("cornerRadius") { view: LocationButtonView, radius: Double? ->
        view.cornerRadius = radius
      }

      Prop("stretchesWidth") { view: LocationButtonView, stretchesWidth: Boolean? ->
        view.stretchesWidth = stretchesWidth ?: false
      }

      OnViewDidUpdateProps { view: LocationButtonView ->
        view.applyProps()
      }
    }

    // Permissions
    AsyncFunction("requestForegroundPermissions") Coroutine { options: RequestPermissionsOptions? ->
      permissionsManager.requestForegroundPermissions(options)
      return@Coroutine permissionsManager.getLocationPermissions(background = false)
    }

    AsyncFunction("getForegroundPermissions") Coroutine { ->
      return@Coroutine permissionsManager.getLocationPermissions(background = false)
    }

    AsyncFunction("requestBackgroundPermissions") Coroutine { _: RequestPermissionsOptions? ->
      permissionsManager.requestBackgroundPermissions()
      return@Coroutine permissionsManager.getLocationPermissions(background = true)
    }

    AsyncFunction("getBackgroundPermissions") Coroutine { ->
      return@Coroutine permissionsManager.getLocationPermissions(background = true)
    }

    AsyncFunction("geocode") Coroutine { address: String, options: GeocodeOptions? ->
      if (address.isBlank()) {
        return@Coroutine emptyList()
      }
      return@Coroutine geocode(
        context,
        appContext.jsLogger,
        GeocodingQuery.ByAddress(address),
        options?.locale
      )
    }

    AsyncFunction("reverseGeocode") Coroutine { coordinates: Coordinates, options: ReverseGeocodeOptions? ->
      if (!coordinates.areValid()) {
        throw InvalidCoordinatesException()
      }
      return@Coroutine geocode(
        context,
        appContext.jsLogger,
        GeocodingQuery.ByCoordinates(coordinates),
        options?.locale
      )
    }

    AsyncFunction("requestNotificationPermissions") Coroutine { ->
      permissionsManager.requestNotificationPermissions()
      return@Coroutine permissionsManager.getNotificationPermissions(context)
    }

    AsyncFunction("getNotificationPermissions") Coroutine { ->
      return@Coroutine permissionsManager.getNotificationPermissions(context)
    }

    // Location providers
    Function("setLocationProvider") { locationProvider: SharedRef<LocationProvider> ->
      currentLocationProvider = locationProvider.ref
    }

    Function("getSelectedLocationProviderName") {
      currentLocationProvider.name
    }

    Class("LocationProvider") {
      StaticFunction("Gms") { ->
        fusedLocationProviderInstance
      }
      StaticFunction("Android") { ->
        androidLocationProviderInstance
      }
      StaticFunction("Fallback") { providers: List<SharedRef<LocationProvider>> ->
        SharedRef(FallbackLocationProvider(providers.map { it.ref }))
      }
    }

    AsyncFunction("getPosition") Coroutine { options: GetPositionOptions? ->
      permissionsManager.ensureForegroundPermissions()
      val providerOptions = (options ?: GetPositionOptions()).toProviderOptions()
      return@Coroutine currentLocationProvider.getPosition(providerOptions).getOrNull("getPosition")
    }

    Function("watchPosition") { profile: LocationProfile? ->
      permissionsManager.ensureForegroundPermissions()
      val parameters = (profile ?: LocationProfile.DEFAULT).watchParameters()
      return@Function PositionWatchHandle(registerWatch(parameters, currentLocationProvider.watchPosition().getOrThrow("watchPosition")))
    }

    Function("watchHeading") { options: HeadingWatchOptions? ->
      val filter = validatedHeadingFilter(options?.filter ?: DEFAULT_HEADING_FILTER)
      val trueHeading = options?.trueHeading ?: true
      val parameters = WatchHeadingParameters(filter, trueHeading)
      val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
      val source = HeadingUpdatesSource(sensorManager)
      if (!source.canDeliverUpdates()) {
        throw HeadingUnavailableException()
      }
      if (trueHeading) {
        refreshHeadingReferencePosition()
      }
      return@Function HeadingWatchHandle(registerWatch(parameters, source), ::refreshHeadingReferencePosition)
    }

    Function("hasLocationServicesEnabled") { ->
      locationManager.hasLocationServicesEnabled()
    }

    Class(LocationUpdatesHandle::class) {
      Constructor { taskName: String, profile: LocationProfile? ->
        LocationUpdatesHandle(taskName, profile ?: LocationProfile.DEFAULT, currentLocationProvider)
      }

      Function("withProfile") { handle: LocationUpdatesHandle, profile: LocationProfile ->
        handle.profile = profile
      }

      AsyncFunction("start") { handle: LocationUpdatesHandle ->
        handle.start(permissionsManager, taskManager)
      }

      AsyncFunction("stop") { handle: LocationUpdatesHandle ->
        handle.stop(taskManager)
      }

      AsyncFunction("hasStarted") { handle: LocationUpdatesHandle ->
        return@AsyncFunction handle.hasStarted(taskManager)
      }

      Function("status") { handle: LocationUpdatesHandle ->
        return@Function handle.status(taskManager)
      }
    }

    Class(GeofencingHandle::class) {
      Constructor { taskName: String ->
        GeofencingHandle(taskName, currentLocationProvider)
      }

      AsyncFunction("start") { handle: GeofencingHandle, regions: List<GeofencingRegion> ->
        handle.start(regions, locationManager, permissionsManager, taskManager)
      }

      AsyncFunction("stop") { handle: GeofencingHandle ->
        handle.stop(taskManager)
      }

      AsyncFunction("hasStarted") { handle: GeofencingHandle ->
        return@AsyncFunction handle.hasStarted(taskManager)
      }
    }

    AsyncFunction("enableLocationServices") Coroutine { ->
      if (locationManager.hasLocationServicesEnabled()) {
        return@Coroutine true
      }
      locationServicesPrompt?.let {
        return@Coroutine it.await()
      }

      val promptResult = CompletableDeferred<Boolean>()
      locationServicesPrompt = promptResult
      try {
        val enableServicesResult = currentLocationProvider
          .enableLocationServices(appContext.throwingActivity)
          .getOrThrow("enableLocationServices")

        when (enableServicesResult) {
          is EnableLocationServicesResult.Disabled -> promptResult.complete(false)
          is EnableLocationServicesResult.Enabled -> promptResult.complete(true)
          is EnableLocationServicesResult.ResolutionPending -> {}
        }

        return@Coroutine promptResult.await()
      } catch (cause: Throwable) {
        promptResult.completeExceptionally(cause)
        throw cause
      } finally {
        locationServicesPrompt = null
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode == SETTINGS_REQUEST_CODE) {
        locationServicesPrompt?.complete(locationManager.hasLocationServicesEnabled())
      }
    }

    Class("BackgroundSession") {
      StaticAsyncFunction("ensureStarted") Coroutine { backgroundSessionOptions: BackgroundSessionOptions? ->
        if (!LocationForegroundService.isForegroundServiceRequired) {
          return@Coroutine
        }
        permissionsManager.ensureForegroundServicePermissions()
        if (!permissionsManager.hasNotificationPermission()) {
          appContext.jsLogger?.warn(MISSING_NOTIFICATION_PERMISSION_WARNING)
        }

        val requested = backgroundSessionOptions
        val options = if (requested != null) {
          BackgroundSessionOptions.persist(context, requested)
          requested
        } else {
          BackgroundSessionOptions.readPersisted(context)
            ?: BackgroundSessionOptions().also { BackgroundSessionOptions.persist(context, it) }
        }

        val sessionState = LocationForegroundService.startOrUpdate(context, options, updateOnly = !isForegrounded)
        if (sessionState !is SessionState.Starting) {
          return@Coroutine
        }

        when (val result = withTimeoutOrNull(4.seconds) { sessionState.promotion.await() }) {
          is ServicePromotionResult.Failed ->
            throw result.cause as? CodedException ?: ServicePromotionFailedException(result.cause)
          ServicePromotionResult.Promoted -> {}
          null -> throw ServicePromotionTimedOutException()
        }
      }

      StaticAsyncFunction("stop") Coroutine { ->
        val currentState = LocationForegroundService.state
        if (currentState is SessionState.Starting) {
          withTimeoutOrNull(4.seconds) { currentState.promotion.await() }
        }
        LocationForegroundService.stop(context)
      }

      StaticFunction("status") {
        LocationForegroundService.status()
      }
    }

    Class(PositionWatchHandle::class) {
      Constructor {
        throw WatchHandleCreationException("PositionWatchHandle")
      }

      Events(POSITION_CHANGED)

      Function("pause") { handle: PositionWatchHandle ->
        handle.pause()
      }

      Function("resume") { handle: PositionWatchHandle ->
        return@Function handle.resume()
      }

      Function("withProfile") { handle: PositionWatchHandle, profile: LocationProfile ->
        handle.withProfile(profile)
      }

      Function("withInterval") { handle: PositionWatchHandle, interval: Duration ->
        handle.withInterval(interval)
      }

      Function("restart") { handle: PositionWatchHandle ->
        return@Function handle.restart()
      }

      Function("status") { handle: PositionWatchHandle ->
        handle.status(isForegrounded)
      }
    }

    Class(HeadingWatchHandle::class) {
      Constructor {
        throw WatchHandleCreationException("HeadingWatchHandle")
      }

      Events(HEADING_CHANGED)

      Function("pause") { handle: HeadingWatchHandle ->
        handle.pause()
      }

      Function("resume") { handle: HeadingWatchHandle ->
        handle.resume()
      }

      Function("withFilter") { handle: HeadingWatchHandle, degrees: Double ->
        handle.withFilter(degrees)
      }

      Function("withTrueHeading") { handle: HeadingWatchHandle, enabled: Boolean ->
        handle.withTrueHeading(enabled)
      }

      Function("restart") { handle: HeadingWatchHandle ->
        return@Function handle.restart()
      }

      Function("status") { handle: HeadingWatchHandle ->
        handle.status(isForegrounded)
      }
    }

    OnDestroy {
      modulesStarted.decrementAndGet()
      synchronized(watchSessions) {
        for (session in watchSessions) {
          session.get()?.release()
        }
      }
    }

    OnActivityEntersForeground {
      isForegrounded = true
      updateWatchSessions()

      appContext.backgroundCoroutineScope.launch {
        try {
          BackgroundSessionOptions.readPersisted(context)?.let {
            permissionsManager.ensureForegroundServicePermissions()
            val sessionState = LocationForegroundService.startOrUpdate(context, it, updateOnly = !isForegrounded)
            if (sessionState is SessionState.Starting) {
              sessionState.promotion.await()
              updateWatchSessions()
            }
          }
        } catch (e: CancellationException) {
          throw e
        } catch (e: Exception) {
          appContext.jsLogger?.warn("[expo-location] Could not restart the background session after entering the foreground", e)
        }
      }
    }

    OnActivityEntersBackground {
      isForegrounded = false
      updateWatchSessions()
      startPollingForegroundService()
    }
  }

  private var pollForegroundServiceJob: Job? = null
  private var headingReferenceJob: Job? = null

  // Poll the foreground service so that if it promotes or dies we can update the watch sessions.
  private fun startPollingForegroundService() {
    if (pollForegroundServiceJob != null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return
    }
    pollForegroundServiceJob = appContext.mainQueue.launch {
      var previousAreUpdatesAllowed: Boolean? = null
      while (isActive) {
        val areUpdatesAllowed = shouldWatchersRun()

        if (areUpdatesAllowed != previousAreUpdatesAllowed) {
          updateWatchSessions()
        }

        if (LocationForegroundService.status().state == BackgroundSessionState.NOT_RUNNING || isForegrounded) {
          pollForegroundServiceJob = null
          return@launch
        }

        previousAreUpdatesAllowed = areUpdatesAllowed
        delay(1.seconds)
      }
    }
  }

  companion object {
    val modulesStarted = AtomicInteger(0)

    @Volatile var headingDeclination: Double? = null
  }
}
