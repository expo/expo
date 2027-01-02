package expo.modules.camera.tasks

import androidx.exifinterface.media.ExifInterface
import org.junit.Assert.assertEquals
import org.junit.Test

class DisplaySizeTest {
  @Test
  fun `swaps the size of unrotated pixels for quarter-turn orientations`() {
    listOf(
      ExifInterface.ORIENTATION_TRANSPOSE,
      ExifInterface.ORIENTATION_ROTATE_90,
      ExifInterface.ORIENTATION_TRANSVERSE,
      ExifInterface.ORIENTATION_ROTATE_270
    ).forEach { orientation ->
      assertEquals(
        "orientation $orientation",
        960 to 1280,
        getDisplaySize(1280, 960, orientation, rotatesPixels = false)
      )
    }
  }

  @Test
  fun `keeps the size of unrotated pixels for other orientations`() {
    listOf(
      ExifInterface.ORIENTATION_UNDEFINED,
      ExifInterface.ORIENTATION_NORMAL,
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL,
      ExifInterface.ORIENTATION_ROTATE_180,
      ExifInterface.ORIENTATION_FLIP_VERTICAL
    ).forEach { orientation ->
      assertEquals(
        "orientation $orientation",
        1280 to 960,
        getDisplaySize(1280, 960, orientation, rotatesPixels = false)
      )
    }
  }

  @Test
  fun `keeps the size of rotated pixels`() {
    assertEquals(
      960 to 1280,
      getDisplaySize(960, 1280, ExifInterface.ORIENTATION_ROTATE_90, rotatesPixels = true)
    )
  }
}
