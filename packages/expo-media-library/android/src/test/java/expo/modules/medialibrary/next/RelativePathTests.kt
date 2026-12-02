package expo.modules.medialibrary.next

import expo.modules.medialibrary.next.objects.wrappers.RelativePath
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

internal class RelativePathTests {
  @Test
  fun `accepts album names with punctuation, accents and emoji`() {
    listOf(
      "Pictures/Trip Thassos/",
      "Pictures/17.–24. May 2026/",
      "Pictures/Tom & Jerry's (best) trip!/",
      "Pictures/Köln · Café/",
      "Pictures/Beach 🏖️/",
      "Pictures/.hidden/",
      "DCIM/Camera/"
    ).forEach { assertTrue(it, RelativePath.isValid(it)) }
  }

  @Test
  fun `rejects empty, dot and FAT-invalid segments`() {
    listOf(
      "Pictures/Trip",
      "Pictures//",
      "Pictures/../",
      "Pictures/./",
      "Pictures/Trip: Italy/",
      "Pictures/A?B/",
      "Pictures/A\\B/",
      "Pictures/A\u0000B/"
    ).forEach { assertFalse(it, RelativePath.isValid(it)) }
  }
}
