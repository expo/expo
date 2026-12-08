package expo.modules.devmenu.detectors

import android.hardware.SensorManager
import com.google.common.truth.Truth.assertThat
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
internal class ShakeDetectorTest {
  private fun msToNs(ms: Long) = TimeUnit.MILLISECONDS.toNanos(ms)

  @Test
  fun `does not trigger from gravity or small bumps when held upright in portrait`() {
    var shakes = 0
    val detector = ShakeDetector { shakes++ }

    // Seed gravity in portrait orientation (y = +9.81)
    detector.onAccelerometerData(0f, SensorManager.GRAVITY_EARTH, 0f, msToNs(0))
    // Gentle 0.4g bump along Y while upright should not trigger
    detector.onAccelerometerData(0f, SensorManager.GRAVITY_EARTH + 4f, 0f, msToNs(100))
    detector.onAccelerometerData(0f, SensorManager.GRAVITY_EARTH - 4f, 0f, msToNs(200))
    detector.onAccelerometerData(0f, SensorManager.GRAVITY_EARTH + 4f, 0f, msToNs(300))

    assertThat(shakes).isEqualTo(0)
  }

  @Test
  fun `triggers after minRecordedShakes alternating forces within the time window`() {
    var shakes = 0
    val detector = ShakeDetector { shakes++ }

    detector.onAccelerometerData(0f, SensorManager.GRAVITY_EARTH, 0f, msToNs(0))
    detector.onAccelerometerData(25f, SensorManager.GRAVITY_EARTH, 0f, msToNs(100))
    detector.onAccelerometerData(-25f, SensorManager.GRAVITY_EARTH, 0f, msToNs(200))
    detector.onAccelerometerData(25f, SensorManager.GRAVITY_EARTH, 0f, msToNs(300))

    assertThat(shakes).isEqualTo(1)
  }

  @Test
  fun `expires isolated bumps separated by more than the shake window`() {
    var shakes = 0
    val detector = ShakeDetector { shakes++ }

    detector.onAccelerometerData(0f, 0f, SensorManager.GRAVITY_EARTH, msToNs(0))
    detector.onAccelerometerData(25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(100))
    // 2 seconds later — previous shake should expire
    detector.onAccelerometerData(-25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(2_100))
    // Another 2 seconds later — previous shake should expire
    detector.onAccelerometerData(25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(4_100))

    assertThat(shakes).isEqualTo(0)
  }

  @Test
  fun `enforces cooldown after dispatching a shake`() {
    var shakes = 0
    val detector = ShakeDetector { shakes++ }

    detector.onAccelerometerData(0f, 0f, SensorManager.GRAVITY_EARTH, msToNs(0))
    detector.onAccelerometerData(25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(100))
    detector.onAccelerometerData(-25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(200))
    detector.onAccelerometerData(25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(300))
    assertThat(shakes).isEqualTo(1)

    // Within 600ms cooldown — should be ignored
    detector.onAccelerometerData(-25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(400))
    detector.onAccelerometerData(25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(500))
    detector.onAccelerometerData(-25f, 0f, SensorManager.GRAVITY_EARTH, msToNs(600))
    assertThat(shakes).isEqualTo(1)
  }
}
