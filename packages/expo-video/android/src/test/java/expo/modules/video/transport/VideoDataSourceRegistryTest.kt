package expo.modules.video.transport

import android.content.Context
import android.net.Uri
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import expo.modules.video.enums.ContentType
import expo.modules.video.records.VideoSource
import io.mockk.mockk
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

@UnstableApi
class VideoDataSourceRegistryTest {
  private val context = mockk<Context>()
  private val registered = mutableListOf<String>()
  private val calls = mutableListOf<String>()

  @After
  fun unregisterProviders() {
    registered.forEach { VideoDataSourceRegistry.unregisterProvider(it) }
  }

  @Test
  fun `higher priority wins`() {
    register("low", priority = 1, plan = plan())
    val high = register("high", priority = 10, plan = plan())

    assertSame(high.plan, resolve())
  }

  @Test
  fun `equal priorities go by registration order`() {
    val first = register("first", priority = 5, plan = plan())
    register("second", priority = 5, plan = plan())

    assertSame(first.plan, resolve())
  }

  @Test
  fun `replacing a provider keeps its registration order`() {
    register("a", priority = 5, plan = plan())
    register("b", priority = 5, plan = plan())
    val replacement = register("a", priority = 5, plan = plan())

    assertSame(replacement.plan, resolve())
    assertEquals(listOf("a"), calls)
  }

  @Test
  fun `unregistered providers are not asked`() {
    register("gone", priority = 10, plan = plan())
    val kept = register("kept", priority = 1, plan = plan())
    VideoDataSourceRegistry.unregisterProvider("gone")

    assertSame(kept.plan, resolve())
    assertEquals(listOf("kept"), calls)
  }

  @Test
  fun `a provider returning null falls through to the next`() {
    register("declines", priority = 10, plan = null)
    val accepts = register("accepts", priority = 1, plan = plan())

    assertSame(accepts.plan, resolve())
    assertEquals(listOf("declines", "accepts"), calls)
  }

  @Test
  fun `no matching provider resolves to null`() {
    register("declines", priority = 10, plan = null)

    assertNull(resolve())
  }

  @Test
  fun `a caching source loads through the built-in cache before lower providers`() {
    val above = VideoDataSourceRegistry.BUILT_IN_CACHE_PRIORITY + 1
    register("above", priority = above, plan = null)
    register("at", priority = VideoDataSourceRegistry.BUILT_IN_CACHE_PRIORITY, plan = plan())
    register("below", priority = VideoDataSourceRegistry.BUILT_IN_CACHE_PRIORITY - 1, plan = plan())

    assertNull(resolve(usesCaching = true))
    assertEquals(listOf("above"), calls)
  }

  @Test
  fun `a provider above the built-in cache handles a caching source`() {
    val above = register("above", priority = VideoDataSourceRegistry.BUILT_IN_CACHE_PRIORITY + 1, plan = plan())

    assertSame(above.plan, resolve(usesCaching = true))
  }

  @Test
  fun `a source without caching reaches providers below the built-in cache`() {
    val below = register("below", priority = VideoDataSourceRegistry.BUILT_IN_CACHE_PRIORITY - 1, plan = plan())

    assertSame(below.plan, resolve(usesCaching = false))
  }

  @Test
  fun `a source without a uri resolves to null`() {
    register("accepts", priority = 10, plan = plan())

    assertNull(VideoDataSourceRegistry.resolveLoadPlan(context, VideoSource(uri = null)))
    assertEquals(emptyList<String>(), calls)
  }

  @Test
  fun `a plan reports the content type it is given`() {
    val plan = plan()
    val hls = plan.withReportedContentTypeHint(ContentType.HLS)

    assertNull(plan.reportedContentTypeHint)
    assertEquals(ContentType.HLS, hls.reportedContentTypeHint)
    assertSame(plan.dataSourceFactory, hls.dataSourceFactory)
  }

  private fun resolve(usesCaching: Boolean = false): VideoDataSourceLoadPlan? {
    val source = VideoDataSourceDescriptor(
      uri = mockk<Uri>(),
      headers = null,
      usesCaching = usesCaching,
      hasDRM = false,
      contentTypeHint = ContentType.AUTO
    )
    return VideoDataSourceRegistry.resolveLoadPlan(source, context)
  }

  private fun register(identifier: String, priority: Int, plan: VideoDataSourceLoadPlan?): TestProvider {
    val provider = TestProvider(identifier, priority, plan, calls)
    VideoDataSourceRegistry.registerProvider(provider)
    registered.add(identifier)
    return provider
  }

  private fun plan() = VideoDataSourceLoadPlan(DataSource.Factory { throw UnsupportedOperationException() })

  private class TestProvider(
    override val identifier: String,
    override val priority: Int,
    val plan: VideoDataSourceLoadPlan?,
    private val calls: MutableList<String>
  ) : VideoDataSourceProvider {
    override fun makeLoadPlan(source: VideoDataSourceDescriptor, context: Context): VideoDataSourceLoadPlan? {
      calls.add(identifier)
      return plan
    }
  }
}
