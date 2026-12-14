package expo.modules.image

import android.util.Base64
import com.bumptech.glide.load.Options
import com.bumptech.glide.load.engine.bitmap_recycle.BitmapPoolAdapter
import com.bumptech.glide.load.engine.bitmap_recycle.LruArrayPool
import com.bumptech.glide.load.resource.bitmap.DefaultImageHeaderParser
import com.bumptech.glide.load.resource.bitmap.DownsampleStrategy
import com.bumptech.glide.load.resource.gif.ByteBufferGifDecoder
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import java.nio.ByteBuffer

@RunWith(RobolectricTestRunner::class)
class GifDownsampleStrategyDecoderTest {
  // A 64x64 single-frame GIF.
  private val gif = Base64.decode(
    "R0lGODlhQABAAIAAAP8AAAAA/ywAAAAAQABAAAACRYSPqcvtD6OctNqLs968+w+G4kiW5omm6sq27gvH8kzX9o3n+s73/g8MCofEovGITCqXzKbzCY1Kp9Sq9YrNarfcrhdQAAA7",
    Base64.DEFAULT
  )

  @Test
  fun `decodes a GIF at its own size when the downsample strategy is NONE`() {
    val context = RuntimeEnvironment.getApplication()
    val decoder = GifDownsampleStrategyDecoder(
      ByteBufferGifDecoder(context, listOf(DefaultImageHeaderParser()), BitmapPoolAdapter(), LruArrayPool())
    )
    val options = Options().set(DownsampleStrategy.OPTION, DownsampleStrategy.NONE)

    val drawable = decoder.decode(ByteBuffer.wrap(gif), 16, 16, options)!!.get()

    assertEquals(64, drawable.firstFrame.width)
    assertEquals(64, drawable.firstFrame.height)
  }
}
