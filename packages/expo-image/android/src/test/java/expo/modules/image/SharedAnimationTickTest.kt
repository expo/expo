package expo.modules.image

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.Animatable
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.os.Looper
import com.bumptech.glide.Glide
import com.bumptech.glide.load.resource.gif.GifDrawable
import io.mockk.every
import io.mockk.mockk
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
class SharedAnimationTickTest {
  @Before
  fun resetTick() {
    SharedAnimationTick.isUsed = false
    SharedAnimationTick.canHoldBitmaps = false
  }

  @After
  fun flushPendingTick() = waitForTick()

  @Test
  fun runningAnimationsRedrawTogetherOnTheNextTick() {
    val first = animatedView()
    val second = animatedView()

    first.drawable.invalidateSelf()
    second.drawable.invalidateSelf()

    assertFalse(shadowOf(first).wasInvalidated())
    assertFalse(shadowOf(second).wasInvalidated())

    waitForTick()

    assertTrue(shadowOf(first).wasInvalidated())
    assertTrue(shadowOf(second).wasInvalidated())
  }

  @Test
  fun bitmapStaysOutOfThePoolUntilTheNextTick() {
    val pool = SharedAnimationTickBitmapPool(POOL_SIZE)
    animatedView()
    val bitmap = createBitmap()

    pool.put(bitmap)
    assertNotSame(bitmap, pool.getDirty(SIZE, SIZE, Bitmap.Config.ARGB_8888))

    waitForTick()
    assertSame(bitmap, pool.getDirty(SIZE, SIZE, Bitmap.Config.ARGB_8888))
  }

  @Test
  fun bitmapReturnsToThePoolInALaterMessageThanTheTick() {
    val view = animatedView()
    var isReleased = false

    // Glide releases the first frame of a GIF before it reports the next one.
    SharedAnimationTick.runAfterTick { isReleased = true }
    view.drawable.invalidateSelf()

    // The tick only requests the redraw. The redraw runs before the messages that are posted after the request.
    shadowOf(Looper.getMainLooper()).runOneTask()
    assertTrue(shadowOf(view).wasInvalidated())
    assertFalse(isReleased)

    shadowOf(Looper.getMainLooper()).runOneTask()
    assertTrue(isReleased)
  }

  @Test
  fun bitmapReturnsToThePoolAtOnceWhenNoViewUsesTheTick() {
    val pool = SharedAnimationTickBitmapPool(POOL_SIZE)
    val bitmap = createBitmap()

    pool.put(bitmap)

    assertSame(bitmap, pool.getDirty(SIZE, SIZE, Bitmap.Config.ARGB_8888))
  }

  @Test
  fun glideGifWaitsForTheTickOnlyWhenThePoolCanHoldItsBitmaps() {
    val view = animatedView(mockk<GifDrawable>(relaxed = true) { every { isRunning } returns true })

    view.invalidateDrawable(view.drawable)
    assertTrue(shadowOf(view).wasInvalidated())

    shadowOf(view).clearWasInvalidated()
    SharedAnimationTickBitmapPool(POOL_SIZE)
    view.invalidateDrawable(view.drawable)
    assertFalse(shadowOf(view).wasInvalidated())
  }

  @Test
  fun glideUsesThePoolThatHoldsBitmaps() {
    assertTrue(Glide.get(RuntimeEnvironment.getApplication()).bitmapPool is SharedAnimationTickBitmapPool)
  }

  private fun waitForTick() =
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(SharedAnimationTick.INTERVAL_MS))

  private fun createBitmap() = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888)

  private fun animatedView(drawable: Drawable = FakeAnimatedDrawable()): ExpoImageView {
    val view = ExpoImageView(RuntimeEnvironment.getApplication())
    view.sharedAnimationTick = true
    view.setImageDrawable(drawable)
    shadowOf(view).clearWasInvalidated()
    return view
  }

  private class FakeAnimatedDrawable :
    ColorDrawable(Color.RED),
    Animatable {
    override fun start() = Unit

    override fun stop() = Unit

    override fun isRunning() = true
  }

  private companion object {
    const val SIZE = 10
    const val POOL_SIZE = 1_000_000L
  }
}
