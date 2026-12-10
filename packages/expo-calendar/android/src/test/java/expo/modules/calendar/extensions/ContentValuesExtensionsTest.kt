package expo.modules.calendar.extensions

import android.content.ContentValues
import org.junit.Assert
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class ContentValuesExtensionsTest {
  @Test
  fun `given true, when putBooleanAsInt, then stores integer 1`() {
    val values = ContentValues()

    values.putBooleanAsInt("flag", true)

    Assert.assertEquals(1, values.get("flag"))
  }

  @Test
  fun `given false, when putBooleanAsInt, then stores integer 0`() {
    val values = ContentValues()

    values.putBooleanAsInt("flag", false)

    Assert.assertEquals(0, values.get("flag"))
  }

  @Test
  fun `given null, when putBooleanAsInt, then stores null under the key`() {
    val values = ContentValues()

    values.putBooleanAsInt("flag", null)

    Assert.assertTrue(values.containsKey("flag"))
    Assert.assertNull(values.get("flag"))
  }
}
