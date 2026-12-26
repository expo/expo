package expo.modules.medialibrary.next.objects.wrappers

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
      "Pictures/${"a".repeat(255)}/",
      "DCIM/Camera/"
    ).forEach { assertTrue(it, RelativePath.isValid(it)) }
  }

  @Test
  fun `rejects segments MediaStore would rename`() {
    listOf(
      "Pictures/Trip",
      "Pictures//",
      "Pictures/../",
      "Pictures/./",
      "Pictures/.hidden/",
      "Pictures/Trip: Italy/",
      "Pictures/A?B/",
      "Pictures/A\\B/",
      "Pictures/A\u0000B/",
      "Pictures/A\u007FB/",
      "Pictures/${"a".repeat(256)}/",
      "Pictures/${"🏖️".repeat(37)}/"
    ).forEach { assertFalse(it, RelativePath.isValid(it)) }
  }
}
