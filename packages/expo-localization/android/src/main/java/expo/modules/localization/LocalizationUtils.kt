package expo.modules.localization

import android.content.Context
import android.icu.util.LocaleData
import android.icu.util.ULocale
import android.os.Build.VERSION
import android.os.Build.VERSION_CODES
import android.text.TextUtils
import androidx.core.app.LocaleManagerCompat
import java.util.Calendar
import java.util.Locale

val USES_IMPERIAL = listOf("US", "LR", "MM")

// https://wisevoter.com/country-rankings/countries-that-use-fahrenheit/
val USES_FAHRENHEIT = listOf("AG", "BZ", "VG", "FM", "MH", "MS", "KN", "BS", "CY", "TC", "US", "LR", "PW", "KY")

fun getCountryCode(locale: Locale): String? {
  return runCatching {
    val country = locale.country
    if (TextUtils.isEmpty(country)) {
      null
    } else {
      country
    }
  }.getOrNull()
}

fun getSystemProperty(key: String): String {
  return runCatching {
    val systemProperties = Class.forName("android.os.SystemProperties")
    val get = systemProperties.getMethod("get", String::class.java)
    get.invoke(systemProperties, key) as String
  }.getOrNull() ?: ""
}

fun getSystemLocale(context: Context?): Locale {
  return context?.let { LocaleManagerCompat.getSystemLocales(it).get(0) } ?: Locale.getDefault()
}

fun getRegionLocale(context: Context?): Locale {
  val systemLocale = getSystemLocale(context)
  val miuiRegion = getSystemProperty("ro.miui.region")

  if (miuiRegion.isEmpty()) {
    return systemLocale
  }

  return runCatching {
    Locale.Builder().setLocale(systemLocale).setRegion(miuiRegion).build()
  }.getOrDefault(systemLocale)
}

fun getRegion(context: Context?): String? {
  return getCountryCode(getRegionLocale(context))
}

fun getMeasurementSystem(locale: Locale): String? {
  // Android stores the "Measurement system" regional preference as the `ms` keyword. ICU reads only the region.
  when (locale.getUnicodeLocaleType("ms")) {
    "metric" -> return "metric"
    "uksystem" -> return "uk"
    "ussystem" -> return "us"
  }
  return if (VERSION.SDK_INT >= VERSION_CODES.P) {
    when (LocaleData.getMeasurementSystem(ULocale.forLocale(locale))) {
      LocaleData.MeasurementSystem.SI -> "metric"
      LocaleData.MeasurementSystem.UK -> "uk"
      LocaleData.MeasurementSystem.US -> "us"
      else -> "metric"
    }
  } else {
    val countryCode = getCountryCode(locale)
    if (countryCode == "GB") {
      "uk"
    } else if (USES_IMPERIAL.contains(countryCode)) {
      "us"
    } else {
      "metric"
    }
  }
}

fun getFirstWeekday(locale: Locale): Int {
  // Android stores the "First day of week" regional preference as the `fw` keyword.
  when (locale.getUnicodeLocaleType("fw")) {
    "sun" -> return Calendar.SUNDAY
    "mon" -> return Calendar.MONDAY
    "tue" -> return Calendar.TUESDAY
    "wed" -> return Calendar.WEDNESDAY
    "thu" -> return Calendar.THURSDAY
    "fri" -> return Calendar.FRIDAY
    "sat" -> return Calendar.SATURDAY
  }

  return Calendar.getInstance(locale).firstDayOfWeek
}

fun getTemperatureUnit(locale: Locale): String? {
  when (locale.getUnicodeLocaleType("mu")) {
    "celsius" -> return "celsius"
    // BCP 47 limits a keyword value to 8 characters.
    "fahrenhe" -> return "fahrenheit"
  }
  val countryCode = getCountryCode(locale) ?: return null
  return if (USES_FAHRENHEIT.contains(countryCode)) {
    "fahrenheit"
  } else {
    "celsius"
  }
}
