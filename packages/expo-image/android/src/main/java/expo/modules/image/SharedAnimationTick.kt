package expo.modules.image

import android.os.Handler
import android.os.Looper
import android.os.SystemClock

internal object SharedAnimationTick {
  const val INTERVAL_MS = 50L

  /** Becomes `true` when the first view turns on the `sharedAnimationTick` prop, and stays `true`. */
  var isUsed = false

  /** Whether Glide uses [SharedAnimationTickBitmapPool]. An app with its own `AppGlideModule` has another pool. */
  var canHoldBitmaps = false

  private val handler = Handler(Looper.getMainLooper())
  private val pendingViews = LinkedHashSet<ExpoImageView>()
  private val pendingActions = ArrayList<() -> Unit>()
  private var isScheduled = false

  private val flush = Runnable {
    isScheduled = false
    val views = pendingViews.toList()
    val actions = pendingActions.toList()
    pendingViews.clear()
    pendingActions.clear()
    views.forEach { it.onSharedAnimationTick() }
    if (actions.isNotEmpty()) {
      // `invalidate` blocks the messages that are posted after it until the redraw is done.
      handler.post { actions.forEach { it() } }
    }
  }

  fun request(view: ExpoImageView) {
    pendingViews.add(view)
    schedule()
  }

  /** Runs [action] after the next tick, when the waiting views are redrawn. */
  fun runAfterTick(action: () -> Unit) {
    pendingActions.add(action)
    schedule()
  }

  private fun schedule() {
    if (isScheduled) {
      return
    }
    isScheduled = true
    val now = SystemClock.uptimeMillis()
    handler.postAtTime(flush, now + INTERVAL_MS - now % INTERVAL_MS)
  }
}
