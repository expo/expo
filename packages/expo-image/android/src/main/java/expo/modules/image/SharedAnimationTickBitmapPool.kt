package expo.modules.image

import android.graphics.Bitmap
import android.os.Looper
import com.bumptech.glide.load.engine.bitmap_recycle.LruBitmapPool

/**
 * Glide releases the previous frame of a GIF as soon as the next one is ready.
 * A view that waits for [SharedAnimationTick] still shows that frame, so this pool takes it back only after the view is redrawn.
 * Otherwise, another image can decode into the bitmap while it is on screen.
 */
internal class SharedAnimationTickBitmapPool(maxSize: Long) : LruBitmapPool(maxSize) {
  init {
    SharedAnimationTick.canHoldBitmaps = true
  }

  override fun put(bitmap: Bitmap) {
    // Glide releases the frames of a GIF on the main thread.
    if (SharedAnimationTick.isUsed && Looper.myLooper() == Looper.getMainLooper()) {
      SharedAnimationTick.runAfterTick { super.put(bitmap) }
    } else {
      super.put(bitmap)
    }
  }
}
