package expo.modules.calendar.extensions

import java.util.Calendar
import java.util.TimeZone

/**
 * The calendar date of this instant in the given time zone (the device zone when null) at midnight UTC,
 * which is how the calendar provider stores the dates of an all-day event.
 */
fun Long.toUtcMidnight(timeZoneId: String?): Long {
  val zone = timeZoneId?.let { TimeZone.getTimeZone(it) } ?: TimeZone.getDefault()
  val date = Calendar.getInstance(zone).apply { timeInMillis = this@toUtcMidnight }
  return Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
    clear()
    set(date.get(Calendar.YEAR), date.get(Calendar.MONTH), date.get(Calendar.DAY_OF_MONTH))
  }.timeInMillis
}
