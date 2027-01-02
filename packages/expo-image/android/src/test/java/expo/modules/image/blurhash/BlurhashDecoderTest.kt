package expo.modules.image.blurhash

import android.graphics.Bitmap
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.util.concurrent.Callable
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors

@RunWith(RobolectricTestRunner::class)
class BlurhashDecoderTest {
  private val blurhashes = listOf(
    "UXKd}K~qfQ4n?bRjM{xuIUIU4nxu-;RjM{of",
    "UHHKd_^iFyOF~UWCRkSh0#5RD*=_={xZ9ujF",
    "UdJ+7o%MRMx]?[xuj1t8RMt7MvodsGt7s+s;",
    "UDJY?}_J2-v#lP9c+d?X5,aL0kIu^1$|9|Rp"
  )

  @After
  fun tearDown() = BlurhashDecoder.clearCache()

  @Test
  fun `decodes the same pixels when several threads fill an empty cache`() {
    val expected = blurhashes.map { decode(it, useCache = false) }
    val executor = Executors.newFixedThreadPool(blurhashes.size)

    try {
      repeat(500) {
        BlurhashDecoder.clearCache()
        val barrier = CyclicBarrier(blurhashes.size)
        val decodes = blurhashes.map { blurhash ->
          executor.submit(
            Callable {
              barrier.await()
              decode(blurhash)
            }
          )
        }
        decodes.forEachIndexed { index, decode ->
          assertArrayEquals(expected[index], decode.get())
        }
      }
    } finally {
      executor.shutdownNow()
    }
  }

  @Test
  fun `does not share cached cosines between sizes with the same number of values`() {
    // Both have 32 * 2 == 16 * 4 cosines in the X axis.
    val wide = "1XKd}K~q"
    val expected = decode(blurhashes[0], useCache = false)

    BlurhashDecoder.clearCache()
    BlurhashDecoder.decode(wide, 32, 32)

    assertArrayEquals(expected, decode(blurhashes[0]))
  }

  private fun decode(blurhash: String, useCache: Boolean = true): IntArray {
    val bitmap: Bitmap = BlurhashDecoder.decode(blurhash, SIZE, SIZE, useCache = useCache)!!
    return IntArray(SIZE * SIZE).also { bitmap.getPixels(it, 0, SIZE, 0, 0, SIZE, SIZE) }
  }

  private companion object {
    const val SIZE = 16
  }
}
