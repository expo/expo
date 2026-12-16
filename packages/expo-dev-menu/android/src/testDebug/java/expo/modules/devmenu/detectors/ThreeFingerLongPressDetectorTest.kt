package expo.modules.devmenu.detectors

import android.view.MotionEvent
import com.google.common.truth.Truth.assertThat
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
internal class ThreeFingerLongPressDetectorTest {
  private fun createMultiTouchEvent(
    action: Int,
    pointerCount: Int,
    offsetX: Float = 0f,
    offsetY: Float = 0f
  ): MotionEvent {
    val properties = Array(pointerCount) { i ->
      MotionEvent.PointerProperties().apply {
        id = i
        toolType = MotionEvent.TOOL_TYPE_FINGER
      }
    }
    val coords = Array(pointerCount) { i ->
      MotionEvent.PointerCoords().apply {
        x = (i * 100f) + offsetX
        y = 100f + offsetY
        pressure = 1f
        size = 1f
      }
    }
    return MotionEvent.obtain(
      0L,
      0L,
      action,
      pointerCount,
      properties,
      coords,
      0,
      0,
      1f,
      1f,
      0,
      0,
      0,
      0
    )
  }

  @Test
  fun `fires only once while three fingers stay pressed across move events`() = runBlocking {
    var triggerCount = 0
    val detector = ThreeFingerLongPressDetector(this, pressTimeMs = 40L) { triggerCount++ }

    val down3 = createMultiTouchEvent(MotionEvent.ACTION_POINTER_DOWN, 3)
    detector.onTouchEvent(down3)
    delay(80L)
    assertThat(triggerCount).isEqualTo(1)

    val move3 = createMultiTouchEvent(MotionEvent.ACTION_MOVE, 3, offsetX = 1f)
    detector.onTouchEvent(move3)
    delay(80L)
    assertThat(triggerCount).isEqualTo(1)

    down3.recycle()
    move3.recycle()
  }

  @Test
  fun `does not re-arm on ACTION_MOVE after movement cancels detection until pointers lift`() = runBlocking {
    var triggerCount = 0
    val detector = ThreeFingerLongPressDetector(this, density = 1f, pressTimeMs = 40L) { triggerCount++ }

    val down3 = createMultiTouchEvent(MotionEvent.ACTION_POINTER_DOWN, 3)
    val moveFar = createMultiTouchEvent(MotionEvent.ACTION_MOVE, 3, offsetX = 50f)
    val moveHold = createMultiTouchEvent(MotionEvent.ACTION_MOVE, 3, offsetX = 51f)

    detector.onTouchEvent(down3)
    detector.onTouchEvent(moveFar)
    detector.onTouchEvent(moveHold)
    delay(80L)
    assertThat(triggerCount).isEqualTo(0)

    val up = createMultiTouchEvent(MotionEvent.ACTION_POINTER_UP, 3)
    val downAgain = createMultiTouchEvent(MotionEvent.ACTION_POINTER_DOWN, 3)
    detector.onTouchEvent(up)
    detector.onTouchEvent(downAgain)
    delay(80L)
    assertThat(triggerCount).isEqualTo(1)

    down3.recycle()
    moveFar.recycle()
    moveHold.recycle()
    up.recycle()
    downAgain.recycle()
  }

  @Test
  fun `cancels detection on ACTION_CANCEL`() = runBlocking {
    var triggerCount = 0
    val detector = ThreeFingerLongPressDetector(this, pressTimeMs = 40L) { triggerCount++ }

    val down3 = createMultiTouchEvent(MotionEvent.ACTION_POINTER_DOWN, 3)
    val cancel = createMultiTouchEvent(MotionEvent.ACTION_CANCEL, 3)

    detector.onTouchEvent(down3)
    detector.onTouchEvent(cancel)
    delay(80L)

    assertThat(triggerCount).isEqualTo(0)

    down3.recycle()
    cancel.recycle()
  }

  @Test
  fun `cancels detection when a fourth finger touches down`() = runBlocking {
    var triggerCount = 0
    val detector = ThreeFingerLongPressDetector(this, pressTimeMs = 40L) { triggerCount++ }

    val down3 = createMultiTouchEvent(MotionEvent.ACTION_POINTER_DOWN, 3)
    val down4 = createMultiTouchEvent(MotionEvent.ACTION_POINTER_DOWN, 4)

    detector.onTouchEvent(down3)
    detector.onTouchEvent(down4)
    delay(80L)

    assertThat(triggerCount).isEqualTo(0)

    down3.recycle()
    down4.recycle()
  }

  @Test
  fun `scales movement tolerance with display density`() = runBlocking {
    var triggerCount = 0
    val detector = ThreeFingerLongPressDetector(this, density = 3f, pressTimeMs = 40L) { triggerCount++ }

    val down3 = createMultiTouchEvent(MotionEvent.ACTION_POINTER_DOWN, 3)
    val move3 = createMultiTouchEvent(MotionEvent.ACTION_MOVE, 3, offsetX = 35f)

    detector.onTouchEvent(down3)
    detector.onTouchEvent(move3)
    delay(80L)

    assertThat(triggerCount).isEqualTo(1)

    down3.recycle()
    move3.recycle()
  }
}
