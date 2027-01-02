package expo.modules.devmenu.detectors

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import java.util.concurrent.TimeUnit
import kotlin.math.abs

private val MIN_TIME_AFTER_SHAKE_NS = TimeUnit.NANOSECONDS.convert(600, TimeUnit.MILLISECONDS)
private val MAX_SHAKE_INTERVAL_NS = TimeUnit.NANOSECONDS.convert(1000, TimeUnit.MILLISECONDS)
private const val REQUIRED_FORCE = SensorManager.GRAVITY_EARTH * 1.33f
private const val GRAVITY_ALPHA = 0.8f

/**
 * Listens for the user shaking their phone. Allocation-less once it starts listening.
 */
class ShakeDetector(private val shakeListener: () -> Unit) : SensorEventListener {
  private var accelerationX = 0f
  private var accelerationY = 0f
  private var accelerationZ = 0f

  private var gravityX = 0f
  private var gravityY = 0f
  private var gravityZ = 0f
  private var hasGravitySample = false

  private var sensorManager: SensorManager? = null
  private var numShakes = 0

  private var lastShakeTimestamp = 0L
  private var lastDispatchedShakeTimestamp = 0L

  var minRecordedShakes = 3

  fun start(manager: SensorManager) {
    if (sensorManager === manager) {
      return
    }
    stop()
    manager
      .getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
      ?.let {
        sensorManager = manager
        manager.registerListener(this, it, SensorManager.SENSOR_DELAY_UI)
        lastDispatchedShakeTimestamp = 0L
        hasGravitySample = false
        reset()
      }
  }

  fun stop() {
    sensorManager?.unregisterListener(this)
    sensorManager = null
  }

  override fun onSensorChanged(sensorEvent: SensorEvent) {
    onAccelerometerData(
      x = sensorEvent.values[0],
      y = sensorEvent.values[1],
      z = sensorEvent.values[2],
      timestampNs = sensorEvent.timestamp
    )
  }

  internal fun onAccelerometerData(x: Float, y: Float, z: Float, timestampNs: Long) {
    if (!hasGravitySample) {
      gravityX = x
      gravityY = y
      gravityZ = z
      hasGravitySample = true
      return
    }

    gravityX = GRAVITY_ALPHA * gravityX + (1f - GRAVITY_ALPHA) * x
    gravityY = GRAVITY_ALPHA * gravityY + (1f - GRAVITY_ALPHA) * y
    gravityZ = GRAVITY_ALPHA * gravityZ + (1f - GRAVITY_ALPHA) * z

    if (lastDispatchedShakeTimestamp != 0L && timestampNs - lastDispatchedShakeTimestamp < MIN_TIME_AFTER_SHAKE_NS) {
      return
    }

    if (numShakes > 0 && timestampNs - lastShakeTimestamp > MAX_SHAKE_INTERVAL_NS) {
      reset()
    }

    val ax = x - gravityX
    val ay = y - gravityY
    val az = z - gravityZ

    var recorded = false
    when {
      atLeastRequiredForce(ax) && ax * accelerationX <= 0 -> {
        numShakes++
        accelerationX = ax
        recorded = true
      }
      atLeastRequiredForce(ay) && ay * accelerationY <= 0 -> {
        numShakes++
        accelerationY = ay
        recorded = true
      }
      atLeastRequiredForce(az) && az * accelerationZ <= 0 -> {
        numShakes++
        accelerationZ = az
        recorded = true
      }
    }

    if (recorded) {
      lastShakeTimestamp = timestampNs
    }

    if (numShakes >= minRecordedShakes) {
      reset()
      lastDispatchedShakeTimestamp = timestampNs
      shakeListener.invoke()
    }
  }

  override fun onAccuracyChanged(sensor: Sensor, i: Int) {}

  private fun reset() {
    numShakes = 0
    lastShakeTimestamp = 0L
    accelerationX = 0f
    accelerationY = 0f
    accelerationZ = 0f
  }

  private fun atLeastRequiredForce(a: Float) = abs(a) > REQUIRED_FORCE
}
