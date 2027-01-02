package expo.modules.image

import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import androidx.core.view.isVisible
import com.bumptech.glide.RequestBuilder
import com.bumptech.glide.RequestManager
import com.bumptech.glide.request.BaseRequestOptions
import com.bumptech.glide.request.target.Target
import expo.modules.image.records.CachePolicy
import expo.modules.image.records.DecodeFormat
import expo.modules.image.records.ImageTransition
import expo.modules.image.records.SourceMap
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.ViewEvent
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkConstructor
import io.mockk.mockkObject
import io.mockk.slot
import io.mockk.spyk
import io.mockk.unmockkAll
import io.mockk.verify
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowChoreographer
import java.lang.ref.WeakReference
import java.time.Duration

@RunWith(RobolectricTestRunner::class)
class ExpoImageViewWrapperTest {
  @After
  fun tearDown() = unmockkAll()

  @Test
  fun createsTheSecondImageViewOnlyForTheNextImage() {
    val wrapper = createWrapper()
    assertEquals(1, wrapper.imageViews().size)

    wrapper.display(ColorDrawable(Color.RED))
    assertEquals(1, wrapper.imageViews().size)

    val next = ColorDrawable(Color.BLUE)
    wrapper.display(next)
    val imageViews = wrapper.imageViews()
    assertEquals(2, imageViews.size)
    assertSame(next, imageViews.single { it.isVisible }.drawable)
  }

  @Test
  fun fadesInTheFirstImageWithoutASecondImageView() {
    val wrapper = createWrapper()
    wrapper.attach()
    wrapper.transition = ImageTransition(duration = 100)
    val drawable = ColorDrawable(Color.RED)

    wrapper.display(drawable)
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))

    val imageView = wrapper.imageViews().single()
    assertSame(drawable, imageView.drawable)
    assertEquals(1f, imageView.alpha)
  }

  @Test
  fun loadsTheImageAgainOnlyWhenAllowDownscalingChanges() {
    val wrapper = createWrapper()

    wrapper.allowDownscaling = true
    assertFalse(wrapper.shouldRerender)

    wrapper.allowDownscaling = false
    assertTrue(wrapper.shouldRerender)
  }

  @Test
  fun loadsTheImageAgainOnlyWhenDecodeFormatChanges() {
    val wrapper = createWrapper()

    wrapper.decodeFormat = DecodeFormat.ARGB_8888
    assertFalse(wrapper.shouldRerender)

    wrapper.decodeFormat = DecodeFormat.RGB_565
    assertTrue(wrapper.shouldRerender)
  }

  @Test
  fun buildsTheRequestOnlyAfterTheFirstLayout() {
    val wrapper = createWrapper()
    val source = spyk(SourceMap(uri = "https://example.com/image.png"))
    every { source.createGlideModelProvider(any()) } returns null
    wrapper.sources = listOf(source)

    // React Native sets the props before the first layout.
    wrapper.rerenderIfNeeded()
    verify(exactly = 0) { source.createGlideModelProvider(any()) }

    wrapper.layout(0, 0, 100, 100)
    verify(exactly = 1) { source.createGlideModelProvider(any()) }
  }

  @Test
  fun displaysTheNewestImageWhenTheSourceChangesTwiceInTheSameMessage() {
    val newestDrawable = ColorDrawable(Color.BLUE)
    val results = listOf(ColorDrawable(Color.GREEN), ColorDrawable(Color.RED), newestDrawable).iterator()
    // Glide delivers an image from the memory cache before `into` returns.
    val targets = recordLoads { it.onResourceReady(results.next(), null) }
    val wrapper = createWrapper()
    wrapper.cachePolicy = CachePolicy.MEMORY_AND_DISK
    wrapper.sources = listOf(SourceMap(uri = "https://example.com/a.png"))
    wrapper.layout(0, 0, 100, 100)
    shadowOf(Looper.getMainLooper()).idle()

    for (name in listOf("b", "c")) {
      wrapper.sources = listOf(SourceMap(uri = "https://example.com/$name.png"))
      wrapper.rerenderIfNeeded()
    }
    assertSame(targets[1], targets[2])
    shadowOf(Looper.getMainLooper()).idle()

    assertSame(newestDrawable, wrapper.imageViews().single { it.isVisible }.drawable)
  }

  @Test
  fun displaysNothingWhenTheSourceIsRemovedAfterAResult() {
    recordLoads { it.onResourceReady(ColorDrawable(Color.RED), null) }
    val wrapper = createWrapper()
    wrapper.sources = listOf(SourceMap(uri = "https://example.com/a.png"))
    wrapper.layout(0, 0, 100, 100)

    wrapper.sources = emptyList()
    wrapper.rerenderIfNeeded()
    shadowOf(Looper.getMainLooper()).idle()

    assertTrue(wrapper.imageViews().all { it.drawable == null })
  }

  @Test
  fun displaysNothingWhenTheViewIsDestroyedAfterAResult() {
    recordLoads { it.onResourceReady(ColorDrawable(Color.RED), null) }
    val wrapper = createWrapper()
    wrapper.sources = listOf(SourceMap(uri = "https://example.com/a.png"))
    wrapper.layout(0, 0, 100, 100)

    wrapper.onViewDestroys()
    shadowOf(Looper.getMainLooper()).idle()

    assertTrue(wrapper.imageViews().all { it.drawable == null })
  }

  @Test
  fun cancelsAReloadWhenTheRecyclingKeyChanges() {
    val targets = recordLoads()
    val wrapper = createWrapper()
    wrapper.recyclingKey = "a"
    wrapper.sources = listOf(SourceMap(uri = "https://example.com/a.png"))
    wrapper.layout(0, 0, 100, 100)
    targets.single().onResourceReady(ColorDrawable(Color.RED), null)
    shadowOf(Looper.getMainLooper()).idle()
    wrapper.layout(0, 0, 50, 50)

    wrapper.recyclingKey = "b"
    wrapper.sources = listOf(SourceMap(uri = "https://example.com/b.png"))
    wrapper.rerenderIfNeeded()

    val (_, reload, newest) = targets
    assertNotSame(reload, newest)
    assertNull(reload.request)
    assertNotNull(newest.request)
    assertTrue(wrapper.imageViews().all { it.drawable == null })
  }

  @Test
  fun clearsBothImageViewsWhenTheRecyclingKeyChangesDuringATransition() {
    val targets = recordLoads()
    val wrapper = createWrapper()
    wrapper.transition = ImageTransition(duration = 100)
    wrapper.recyclingKey = "a"
    for (name in listOf("a", "a-2")) {
      wrapper.sources = listOf(SourceMap(uri = "https://example.com/$name.png"))
      wrapper.rerenderIfNeeded()
      wrapper.layout(0, 0, 100, 100)
      targets.last().onResourceReady(ColorDrawable(Color.RED), null)
      shadowOf(Looper.getMainLooper()).idle()
    }
    assertTrue(wrapper.imageViews().all { it.drawable != null })

    wrapper.recyclingKey = "b"
    wrapper.sources = listOf(SourceMap(uri = "https://example.com/b.png"))
    wrapper.rerenderIfNeeded()

    assertTrue(wrapper.imageViews().all { it.drawable == null })
  }

  @Test
  fun keepsTheNewestImageWhenAnOlderLoadFinishesDuringItsTransition() {
    val (wrapper, older, newest) = changeSourceWhileAPlaceholderIsDisplayed()
    val newestDrawable = ColorDrawable(Color.BLUE)
    wrapper.transition = ImageTransition(duration = 100)

    newest.onResourceReady(newestDrawable, null)
    shadowOf(Looper.getMainLooper()).idle()
    older.onResourceReady(ColorDrawable(Color.RED), null)
    shadowOf(Looper.getMainLooper()).idle()

    assertSame(newestDrawable, wrapper.imageViews().last().drawable)
  }

  @Test
  fun displaysACachedImageAgainWhenTheSourceChangesBackDuringATransition() {
    val drawables = mutableListOf<Drawable>()
    val targets = recordLoads {
      drawables.add(ColorDrawable(Color.RED))
      it.onResourceReady(drawables.last(), null)
    }
    val wrapper = createWrapper()
    // Glide reuses a finished request only when it can use the memory cache.
    wrapper.cachePolicy = CachePolicy.MEMORY_AND_DISK
    wrapper.attach()
    // While the choreographer is paused, each `idleFor` runs one animation frame.
    ShadowChoreographer.setPaused(true)
    wrapper.transition = ImageTransition(duration = 100)
    for (name in listOf("a", "b", "a")) {
      wrapper.sources = listOf(SourceMap(uri = "https://example.com/$name.png"))
      wrapper.rerenderIfNeeded()
      shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(20))
    }
    ShadowChoreographer.setPaused(false)
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))

    assertSame(drawables.last(), wrapper.imageViews().singleOrNull { it.isVisible }?.drawable)
    assertNull(targets[1].request)
  }

  @Test
  fun keepsTheNewestLoadWhenTheSourceChangesBackDuringATransition() {
    val (wrapper, first, second) = changeSourceWhileAPlaceholderIsDisplayed()
    wrapper.transition = ImageTransition(duration = 100)
    second.onResourceReady(ColorDrawable(Color.RED), null)
    shadowOf(Looper.getMainLooper()).idle()
    assertNotNull(first.request)

    wrapper.sources = listOf(SourceMap(uri = "https://example.com/a.png"))
    wrapper.rerenderIfNeeded()
    ShadowChoreographer.setPaused(false)
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))

    assertNotNull(first.request)

    val newestDrawable = ColorDrawable(Color.BLUE)
    first.onResourceReady(newestDrawable, null)
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))

    assertSame(newestDrawable, wrapper.imageViews().single { it.isVisible }.drawable)
  }

  /**
   * Replaces Glide for wrappers created after this call. Loads do not finish on their own, unless [onLoad]
   * finishes them. Their targets are added to the returned list, so a test can finish them in any order.
   */
  private fun recordLoads(onLoad: (ImageViewWrapperTarget) -> Unit = {}): List<ImageViewWrapperTarget> {
    val targets = mutableListOf<ImageViewWrapperTarget>()
    val builder = mockk<RequestBuilder<Drawable>>()
    val model = slot<Any>()
    every { builder.load(capture(model)) } returns builder
    every { builder.downsample(any()) } returns builder
    every { builder.addListener(any()) } returns builder
    every { builder.encodeQuality(any()) } returns builder
    every { builder.format(any()) } returns builder
    every { builder.apply(any<BaseRequestOptions<*>>()) } returns builder
    val requestManager = mockk<RequestManager>()
    every { requestManager.asDrawable() } returns builder
    // Like Glide, these detach the request only after `onLoadCleared`, and clear a target before a different load.
    every { requestManager.clear(any<Target<*>>()) } answers {
      val target = firstArg<Target<*>>()
      if (target.request != null) {
        target.onLoadCleared(null)
        target.setRequest(null)
      }
    }
    val models = mutableMapOf<ImageViewWrapperTarget, Any>()
    every { builder.into(capture(targets)) } answers {
      firstArg<ImageViewWrapperTarget>().also {
        if (it.request == null || models[it] != model.captured) {
          requestManager.clear(it)
          it.setRequest(mockk())
          models[it] = model.captured
        }
        onLoad(it)
      }
    }
    mockkObject(ExpoImageViewWrapper.Companion)
    every { ExpoImageViewWrapper.getOrCreateRequestManager(any(), any()) } returns requestManager

    // Events need a React context.
    mockkConstructor(ViewEvent::class)
    every { anyConstructed<ViewEvent<Any>>().invoke(any()) } returns Unit
    return targets
  }

  /**
   * Returns the view and the targets of its two loads. Both loads are pending, because the displayed
   * placeholder belongs to the older one.
   */
  private fun changeSourceWhileAPlaceholderIsDisplayed(): Triple<ExpoImageViewWrapper, ImageViewWrapperTarget, ImageViewWrapperTarget> {
    val targets = recordLoads()
    val wrapper = createWrapper()
    wrapper.attach()
    // Keeps transitions from ending until the test resumes the choreographer.
    ShadowChoreographer.setPaused(true)
    wrapper.sources = listOf(SourceMap(uri = "https://example.com/a.png"))
    wrapper.rerenderIfNeeded()
    wrapper.onResourceReady(targets.single(), ColorDrawable(Color.GRAY), isPlaceholder = true)
    shadowOf(Looper.getMainLooper()).idle()

    wrapper.sources = listOf(SourceMap(uri = "https://example.com/b.png"))
    wrapper.rerenderIfNeeded()

    val (older, newest) = targets
    assertNotNull(older.request)
    assertNotSame(older, newest)
    return Triple(wrapper, older, newest)
  }

  private fun createWrapper(): ExpoImageViewWrapper {
    val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
    val appContext = mockk<AppContext>(relaxed = true)
    every { appContext.throwingActivity } returns activity
    return ExpoImageViewWrapper(activity, appContext)
  }

  // Transitions start on the next animation frame, which only comes for an attached view.
  private fun ExpoImageViewWrapper.attach() {
    (context as Activity).setContentView(this)
    shadowOf(Looper.getMainLooper()).idle()
  }

  private fun ExpoImageViewWrapper.display(drawable: Drawable) {
    onResourceReady(ImageViewWrapperTarget(WeakReference(this)), drawable)
    shadowOf(Looper.getMainLooper()).idle()
  }

  private fun View.imageViews(): List<ExpoImageView> = when (this) {
    is ExpoImageView -> listOf(this)
    is ViewGroup -> (0 until childCount).flatMap { getChildAt(it).imageViews() }
    else -> emptyList()
  }
}
