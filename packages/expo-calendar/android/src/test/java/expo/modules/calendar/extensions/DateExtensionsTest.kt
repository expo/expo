package expo.modules.calendar.extensions

import org.junit.Assert
import org.junit.Test

class DateExtensionsTest {
  // 2028-09-29T00:00 in Europe/Warsaw (UTC+2) is 2028-09-28T22:00Z.
  private val warsawMidnight = 1_853_791_200_000L
  private val utcMidnight = 1_853_798_400_000L

  @Test
  fun `given local midnight east of UTC, when toUtcMidnight, then keeps the local calendar date`() {
    Assert.assertEquals(utcMidnight, warsawMidnight.toUtcMidnight("Europe/Warsaw"))
  }

  @Test
  fun `given a UTC midnight, when toUtcMidnight in UTC, then returns the same instant`() {
    Assert.assertEquals(utcMidnight, utcMidnight.toUtcMidnight("UTC"))
  }

  @Test
  fun `given local midnight west of UTC, when toUtcMidnight, then keeps the local calendar date`() {
    // 2028-09-29T00:00 in America/Chicago (UTC-5) is 2028-09-29T05:00Z.
    Assert.assertEquals(utcMidnight, (utcMidnight + 5 * 60 * 60 * 1000L).toUtcMidnight("America/Chicago"))
  }

  @Test
  fun `given a time during the day, when toUtcMidnight, then drops the time of day`() {
    Assert.assertEquals(utcMidnight, (utcMidnight + 13 * 60 * 60 * 1000L + 1234L).toUtcMidnight("UTC"))
  }
}
