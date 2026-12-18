package expo.modules.calendar.next.domain.model.event

internal fun EventEntity.occurrenceEnd(): Long? {
  if (dtEnd != null) {
    return dtEnd
  }
  val start = dtStart ?: return null
  val millis = duration?.let(::rfc2445DurationMillis) ?: return null
  return runCatching { Math.addExact(start, millis) }.getOrNull()
}

private val providerDuration = Regex("""([+-])?P(?:(\d+)W|(?:(\d+)D)?(?:T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)""")

/** CalendarProvider also accepts the time form without T, for example P3600S. */
private fun rfc2445DurationMillis(value: String): Long? {
  val match = providerDuration.matchEntire(value) ?: return null
  val parts = match.groupValues
  if (parts.drop(2).all { it.isEmpty() } || value.endsWith('T')) {
    return null
  }
  return runCatching {
    val units = listOf(604800L, 86400L, 3600L, 60L, 1L)
    val seconds = units.foldIndexed(0L) { i, total, unit ->
      val quantity = parts[i + 2].ifEmpty { "0" }.toLong()
      Math.addExact(total, Math.multiplyExact(quantity, unit))
    }
    val signedMillis = if (parts[1] == "-") {
      -1000L
    } else {
      1000L
    }
    Math.multiplyExact(seconds, signedMillis)
  }.getOrNull()
}
