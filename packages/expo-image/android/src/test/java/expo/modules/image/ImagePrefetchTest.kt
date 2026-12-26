package expo.modules.image

import android.content.Context
import android.graphics.drawable.Drawable
import com.bumptech.glide.Glide
import com.bumptech.glide.RequestBuilder
import com.bumptech.glide.load.DataSource
import com.bumptech.glide.load.model.GlideUrl
import com.bumptech.glide.request.RequestListener
import com.bumptech.glide.request.target.Target
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.ModuleHolder
import expo.modules.kotlin.Promise
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkStatic
import io.mockk.spyk
import io.mockk.unmockkStatic
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

private const val THREADS = 4
private const val IMAGES = 40
private const val CALLS = 500

@RunWith(RobolectricTestRunner::class)
class ImagePrefetchTest {
  private val listeners = mutableListOf<RequestListener<Drawable>>()
  private val executor = Executors.newFixedThreadPool(THREADS)

  @Before
  fun setUp() {
    val request = mockk<RequestBuilder<Drawable>>()
    every { request.encodeQuality(any()) } returns request
    every { request.downsample(any()) } returns request
    every { request.listener(any()) } answers {
      listeners.add(firstArg())
      request
    }
    every { request.submit() } returns mockk()

    mockkStatic(Glide::class)
    every { Glide.with(any<Context>()).load(any<GlideUrl>()) } returns request
  }

  @After
  fun tearDown() {
    unmockkStatic(Glide::class)
    executor.shutdownNow()
  }

  @Test
  fun `resolves once when images finish on several threads`() {
    val appContext = mockk<AppContext>(relaxed = true)
    val module = spyk(ExpoImageModule())
    every { module.appContext } returns appContext
    val holder = ModuleHolder(module, null)
    val urls = List(IMAGES) { "https://example.com/$it.png" }

    val resolvedCalls = (1..CALLS).count {
      listeners.clear()
      val resolves = AtomicInteger(0)
      holder.call("prefetch", arrayOf(urls, "disk", null), CountingPromise(resolves))
      finishTogether(listeners.toList())
      resolves.get() == 1
    }

    assertEquals(CALLS, resolvedCalls)
  }

  private fun finishTogether(listeners: List<RequestListener<Drawable>>) {
    val start = CountDownLatch(1)
    val tasks = listeners.chunked(IMAGES / THREADS).map { chunk ->
      executor.submit {
        start.await()
        chunk.forEach { it.onResourceReady(drawable, "", target, DataSource.REMOTE, true) }
      }
    }
    start.countDown()
    tasks.forEach { it.get(10, TimeUnit.SECONDS) }
  }

  private val drawable = mockk<Drawable>()
  private val target = mockk<Target<Drawable>>()
}

private class CountingPromise(private val resolves: AtomicInteger) : Promise {
  override fun resolve(value: Any?) {
    resolves.incrementAndGet()
  }

  override fun reject(code: String?, message: String?, cause: Throwable?) = Unit
}
