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
import expo.modules.location.next.locationProviders.UpdatesSource
import kotlin.math.abs
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.nanoseconds

@OptimizedRecord
class Heading(
  @Field val trueHeading: Double? = null,
  @Field val magneticHeading: Double,
  @Field val accuracy: Double? = null,
  @Field val timestamp: Double
) : Record

internal fun Position.declination(): Double {
  return GeomagneticField(
    coordinates.latitude.toFloat(),
    coordinates.longitude.toFloat(),
    (altitude ?: 0.0).toFloat(),
    System.currentTimeMillis()
  ).declination.toDouble()
}

data class WatchHeadingParameters(val filter: Double)

private fun normalizedDegrees(degrees: Double): Double = (degrees % 360.0 + 360.0) % 360.0

private fun angularDistance(from: Double, to: Double): Double = abs((to - from + 540.0) % 360.0 - 180.0)

private fun SensorEvent.isUnreliable(): Boolean = accuracy == SensorManager.SENSOR_STATUS_UNRELIABLE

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

private fun SensorEvent.toHeading(magneticHeading: Double): Heading = Heading(
  trueHeading = LocationModuleNext.headingDeclination?.let { normalizedDegrees(magneticHeading + it) },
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

private sealed interface Reading {
  data object Unreliable : Reading
  data object Filtered : Reading
  data class Accepted(val heading: Heading) : Reading
}

class HeadingUpdatesSource(
  private val sensorManager: SensorManager
) : UpdatesSource<WatchHeadingParameters>, SensorEventListener {

  @Volatile
  private var onUpdate: ((WatchEvent) -> Unit)? = null
  private var filter = 0.0
  private var lastEmittedHeading: Double? = null
  private var wasUnreliable = false

  // Fallback for devices without a gyroscope, which report no rotation vector sensor.
  private val sensor: Sensor? = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    ?: sensorManager.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR)

  private fun clearSubscription() {
    if (onUpdate != null) {
      onUpdate = null
      sensorManager.unregisterListener(this)
    }
  }

  private fun classify(event: SensorEvent): Reading {
    val hasBecomeUnreliable = event.isUnreliable() && !wasUnreliable
    wasUnreliable = event.isUnreliable()
    if (hasBecomeUnreliable) {
      return Reading.Unreliable
    }
    val magneticHeading = event.magneticHeading()
    val lastHeading = lastEmittedHeading
    if (lastHeading != null && angularDistance(lastHeading, magneticHeading) < filter) {
      return Reading.Filtered
    }
    lastEmittedHeading = magneticHeading
    return Reading.Accepted(event.toHeading(magneticHeading))
  }

  @Synchronized
  override fun startUpdates(parameters: WatchHeadingParameters, onUpdate: (WatchEvent) -> Unit) {
    clearSubscription()
    val sensor = sensor ?: throw HeadingUnavailableException()
    if (!sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI)) {
      throw HeadingUpdatesFailedException("The system could not start the rotation vector sensor")
    }
    filter = parameters.filter
    lastEmittedHeading = null
    wasUnreliable = false
    this.onUpdate = onUpdate
  }

  @Synchronized
  override fun stopUpdates() {
    clearSubscription()
  }

  @Synchronized
  override fun isSubscribed(): Boolean = onUpdate != null

  override fun canDeliverUpdates(): Boolean = sensor != null

  override fun onSensorChanged(event: SensorEvent?) {
    event ?: return
    val onUpdate = this.onUpdate ?: return
    val reading = synchronized(this) {
      if (this.onUpdate == null) {
        return
      }
      classify(event)
    }
    when (reading) {
      Reading.Unreliable -> onUpdate(HeadingUnreliableException().toWatchEvent())
      Reading.Filtered -> Unit
      is Reading.Accepted -> onUpdate(WatchEvent(data = reading.heading))
    }
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}

class HeadingWatchHandle(override val session: PausableWatchSession<WatchHeadingParameters>) : WatchHandle(HEADING_CHANGED)

class HeadingUnavailableException :
  CodedException("This device has neither a rotation vector nor a geomagnetic rotation vector sensor, so it cannot report its heading. Catch this error where the app starts watching the heading, and hide compass features on this device")
class HeadingUnreliableException :
  CodedException("The heading sensor is unreliable, usually because of magnetic interference. Ask the user to move the device away from it and calibrate the compass")
class InvalidHeadingFilterException : CodedException("Heading filter must be a finite, non-negative number of degrees")
class HeadingUpdatesFailedException(message: String) : CodedException(message)
