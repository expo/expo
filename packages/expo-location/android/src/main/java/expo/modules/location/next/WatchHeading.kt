package expo.modules.location.next

import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.location.next.locationProviders.GetCurrentPositionOptions
import expo.modules.location.next.locationProviders.LocationPriority
import expo.modules.location.next.locationProviders.UpdatesSource
import kotlin.math.abs
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.nanoseconds
import kotlin.time.Duration.Companion.seconds

@OptimizedRecord
class Heading(
  @Field val trueHeading: Double? = null,
  @Field val magneticHeading: Double,
  @Field val accuracy: Double? = null,
  @Field val timestamp: Double
) : Record

internal val HEADING_REFERENCE_FIX_OPTIONS = GetCurrentPositionOptions(
  maxCachedAge = 1.hours,
  timeout = 60.seconds,
  priority = LocationPriority.LOW_POWER
)

internal fun Position.declination(): Double {
  return GeomagneticField(
    coordinates.latitude.toFloat(),
    coordinates.longitude.toFloat(),
    (altitude ?: 0.0).toFloat(),
    System.currentTimeMillis()
  ).declination.toDouble()
}

class HeadingWatchOptions(
  @Field val filter: Double? = null,
  @Field val trueHeading: Boolean = true
) : Record

data class WatchHeadingParameters(val filter: Double, val trueHeading: Boolean)

private fun normalizedDegrees(degrees: Double): Double = (degrees % 360.0 + 360.0) % 360.0

private fun angularDistance(from: Double, to: Double): Double = abs((to - from + 540.0) % 360.0 - 180.0)

private fun SensorEvent.magneticHeading(): Double {
  val rotationMatrix = FloatArray(9)
  SensorManager.getRotationMatrixFromVector(rotationMatrix, values)
  val orientation = FloatArray(3)
  SensorManager.getOrientation(rotationMatrix, orientation)
  return normalizedDegrees(Math.toDegrees(orientation[0].toDouble()))
}

private fun SensorEvent.headingAccuracy(): Double? = values
  .getOrNull(4)
  ?.takeIf { it >= 0f }
  ?.let { Math.toDegrees(it.toDouble()) }

private fun SensorEvent.epochMillis(): Double {
  val bootTime = System.currentTimeMillis().milliseconds - SystemClock.elapsedRealtimeNanos().nanoseconds
  return (bootTime + timestamp.nanoseconds).inWholeMilliseconds.toDouble()
}

private fun SensorEvent.toHeading(magneticHeading: Double, declination: Double?): Heading = Heading(
  trueHeading = declination?.let { normalizedDegrees(magneticHeading + it) },
  magneticHeading = magneticHeading,
  accuracy = headingAccuracy(),
  timestamp = epochMillis()
)

internal fun validatedHeadingFilter(degrees: Double): Double {
  if (!degrees.isFinite() || degrees < 0.0) {
    throw InvalidHeadingFilterException()
  }
  return degrees
}

class HeadingUpdatesSource(
  private val sensorManager: SensorManager
) : UpdatesSource<WatchHeadingParameters, Heading>, SensorEventListener {

  @Volatile
  private var onUpdate: ((WatchUpdate<Heading>) -> Unit)? = null
  private var filter = 0.0
  private var lastEmittedHeading: Double? = null

  // Fallback for devices without a gyroscope, which report no rotation vector sensor.
  private val sensor: Sensor? = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    ?: sensorManager.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR)

  private fun clearSubscription() {
    if (onUpdate != null) {
      onUpdate = null
      sensorManager.unregisterListener(this)
    }
  }

  @Synchronized
  private fun acceptedHeading(event: SensorEvent): Heading? {
    val magneticHeading = event.magneticHeading()
    val lastHeading = lastEmittedHeading
    if (lastHeading != null && angularDistance(lastHeading, magneticHeading) < filter) {
      return null
    }
    lastEmittedHeading = magneticHeading
    return event.toHeading(magneticHeading, LocationModuleNext.headingDeclination)
  }

  @Synchronized
  override fun startUpdates(parameters: WatchHeadingParameters, onUpdate: (WatchUpdate<Heading>) -> Unit) {
    clearSubscription()
    val sensor = sensor ?: throw HeadingUnavailableException()
    if (!sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI)) {
      throw HeadingUpdatesFailedException("The system could not start the rotation vector sensor")
    }
    filter = parameters.filter
    lastEmittedHeading = null
    this.onUpdate = onUpdate
  }

  @Synchronized
  override fun stopUpdates() {
    clearSubscription()
  }

  @Synchronized
  override fun isSubscribed(): Boolean = onUpdate != null

  override fun canDeliverUpdates(): Boolean = sensor != null

  override fun onSensorChanged(event: SensorEvent) {
    val onUpdate = this.onUpdate ?: return
    val heading = acceptedHeading(event) ?: return
    onUpdate(WatchUpdate.Value(heading))
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}

class HeadingWatchHandle(
  override val session: PausableWatchSession<WatchHeadingParameters, Heading>,
  private val refreshReferencePosition: () -> Unit
) : WatchHandle(HEADING_CHANGED) {
  fun withFilter(degrees: Double): HeadingWatchHandle {
    val filter = validatedHeadingFilter(degrees)
    session.stage { it.copy(filter = filter) }
    return this
  }

  fun withTrueHeading(enabled: Boolean): HeadingWatchHandle {
    session.stage { it.copy(trueHeading = enabled) }
    return this
  }

  override fun restart(): Boolean {
    if (session.stagedParameters.trueHeading) {
      refreshReferencePosition()
    }
    return session.restart()
  }
}

class HeadingUnavailableException :
  CodedException("This device has neither a rotation vector nor a geomagnetic rotation vector sensor, so it cannot report its heading. Catch this error where the app starts watching the heading, and hide compass features on this device")
class InvalidHeadingFilterException : CodedException("Heading filter must be a finite, non-negative number of degrees")
class HeadingUpdatesFailedException(message: String) : CodedException(message)
