package expo.modules.devmenu.detectors

import android.view.MotionEvent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlin.math.abs

private const val PRECISION_DP = 30f
private const val NEEDED_PRESS_TIME = 500L

class ThreeFingerLongPressDetector(
  private val scope: CoroutineScope,
  private val density: Float = 1f,
  private val pressTimeMs: Long = NEEDED_PRESS_TIME,
  private val longPressListener: () -> Unit
) {
  constructor(
    scope: CoroutineScope,
    longPressListener: () -> Unit
  ) : this(scope, density = 1f, pressTimeMs = NEEDED_PRESS_TIME, longPressListener = longPressListener)

  private val precisionPx = PRECISION_DP * density
  private var startPosition = Array(3) { MotionEvent.PointerCoords() }
  private var detectionJob: Job? = null
  private var isGestureBlocked = false

  fun onTouchEvent(event: MotionEvent?) {
    if (event == null) {
      return
    }

    val action = event.actionMasked

    if (action == MotionEvent.ACTION_CANCEL || action == MotionEvent.ACTION_UP) {
      cancelDetection()
      isGestureBlocked = false
      return
    }

    if (action == MotionEvent.ACTION_POINTER_UP) {
      cancelDetection()
      if (event.pointerCount <= 3) {
        isGestureBlocked = false
      }
      return
    }

    if (event.pointerCount != 3) {
      cancelDetection()
      if (event.pointerCount > 3) {
        isGestureBlocked = true
      }
      return
    }

    when {
      !isGestureBlocked && detectionJob == null &&
        (action == MotionEvent.ACTION_POINTER_DOWN || action == MotionEvent.ACTION_MOVE) -> {
        for (i in 0..2) {
          event.getPointerCoords(i, startPosition[i])
        }
        detectionJob = scope.launch {
          delay(pressTimeMs)
          detectionJob = null
          if (isActive) {
            isGestureBlocked = true
            longPressListener()
          }
        }
      }

      action == MotionEvent.ACTION_MOVE && detectionJob != null -> {
        val out = MotionEvent.PointerCoords()
        for (i in 0..2) {
          event.getPointerCoords(i, out)
          if (
            abs(out.x - startPosition[i].x) > precisionPx ||
            abs(out.y - startPosition[i].y) > precisionPx
          ) {
            cancelDetection()
            isGestureBlocked = true
            return
          }
        }
      }
    }
  }

  fun cancelDetection() {
    detectionJob?.cancel()
    detectionJob = null
  }
}
