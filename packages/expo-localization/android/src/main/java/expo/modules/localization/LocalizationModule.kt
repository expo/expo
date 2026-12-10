package expo.modules.localization

import android.content.Context
import android.content.SharedPreferences
import android.os.Build.VERSION
import android.os.Build.VERSION_CODES
import android.text.format.DateFormat
import android.util.LayoutDirection
import android.util.Log
import androidx.core.content.edit
import androidx.core.os.LocaleListCompat
import androidx.core.text.layoutDirection
import com.facebook.react.modules.i18nmanager.I18nUtil
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.text.DecimalFormatSymbols
import java.util.Calendar
import java.util.Currency
import java.util.Locale
import java.util.TimeZone

private const val LOCALIZATION_SETTINGS_CHANGED = "onLocalizationSettingsChanged"

class LocalizationModule : Module() {
  private var observer: () -> Unit = {}

  override fun definition() = ModuleDefinition {
    Name("ExpoLocalization")

    Function("getLocales") {
      return@Function getPreferredLocales()
    }

    Function("getCurrencies") {
      return@Function getCurrencies()
    }

    Function("getCalendar") {
      return@Function if (VERSION.SDK_INT >= VERSION_CODES.O) {
        Calendar.getInstance(getSystemLocale(appContext.reactContext)).calendarType
      } else {
        "gregory"
      }
    }

    Function("getFirstWeekday") {
      return@Function getFirstWeekday(getSystemLocale(appContext.reactContext))
    }

    Function("getMeasurementSystem") {
      return@Function getMeasurementSystem(getSystemLocale(appContext.reactContext))
    }

    Function("getNumberFormat") {
      val symbols = DecimalFormatSymbols.getInstance(getSystemLocale(appContext.reactContext))

      return@Function mapOf(
        "decimalSeparator" to symbols.decimalSeparator.toString(),
        "groupingSeparator" to symbols.groupingSeparator.toString()
      )
    }

    Function("getRegion") {
      return@Function getRegion(appContext.reactContext)
    }

    Function("getTemperatureUnit") {
      return@Function getTemperatureUnit(getSystemLocale(appContext.reactContext))
    }

    Function("getTimeZone") {
      return@Function TimeZone.getDefault().id
    }

    Function("getUses24hourClock") {
      return@Function appContext.reactContext?.let { DateFormat.is24HourFormat(it) }
    }

    Events(LOCALIZATION_SETTINGS_CHANGED)

    OnCreate {
      appContext.reactContext?.let {
        setRTLFromStringResources(it)
      }
      observer = {
        this@LocalizationModule.sendEvent(LOCALIZATION_SETTINGS_CHANGED)
      }
      Notifier.registerObserver(observer)
    }

    OnDestroy {
      Notifier.deregisterObserver(observer)
    }
  }

  private fun setRTLFromStringResources(context: Context) {
    val supportsRTL = context.getString(R.string.ExpoLocalization_supportsRTL).toBooleanStrictOrNull()
    val forcesRTL = context.getString(R.string.ExpoLocalization_forcesRTL).toBooleanStrictOrNull()
    val preferences = context.getSharedPreferences("expo.modules.localization", Context.MODE_PRIVATE)

    // We call these methods before React loads to ensure it gets rendered correctly the first time the app is opened.
    preferences.resolveRTL("supportsRTLSetByConfig", supportsRTL, true)?.let { I18nUtil.instance.allowRTL(context, it) }
    preferences.resolveRTL("forcesRTLSetByConfig", forcesRTL, false)?.let { I18nUtil.instance.forceRTL(context, it) }
  }

  // The config plugin writes only non-default values. When an option is removed, apply the default once,
  // then leave the value to the app's own I18nManager calls.
  private fun SharedPreferences.resolveRTL(key: String, configValue: Boolean?, defaultValue: Boolean): Boolean? {
    val wasSetByConfig = getBoolean(key, true)
    edit { putBoolean(key, configValue != null) }
    return configValue ?: defaultValue.takeIf { wasSetByConfig }
  }

  private fun getCurrencies(): List<Map<String, String>> {
    val systemLocale = getSystemLocale(appContext.reactContext)

    val regionLocale = getRegion(appContext.reactContext)?.let {
      runCatching { Locale.Builder().setLocale(systemLocale).setRegion(it).build() }.getOrNull()
    }

    val preferredLocales = with(LocaleListCompat.getDefault()) {
      (0 until size()).mapNotNull { get(it) }
    }

    val locales = listOf(regionLocale ?: systemLocale) + preferredLocales
    val codes = mutableSetOf<String>()

    return locales.mapNotNull { locale ->
      val currency = runCatching { Currency.getInstance(locale) }.getOrNull()
        ?: return@mapNotNull null

      if (!codes.add(currency.currencyCode)) {
        return@mapNotNull null
      }

      mapOf(
        "code" to currency.currencyCode,
        "symbol" to currency.getSymbol(locale)
      )
    }
  }

  private fun getPreferredLocales(): List<Map<String, Any?>> {
    val locales = mutableListOf<Map<String, Any?>>()
    val localeList: LocaleListCompat = LocaleListCompat.getDefault()
    for (i in 0 until localeList.size()) {
      try {
        val locale: Locale = localeList.get(i) ?: continue
        locales.add(
          mapOf(
            "languageTag" to locale.toLanguageTag(),
            "languageCode" to locale.language,
            "regionCode" to getCountryCode(locale),
            "scriptCode" to locale.script.ifEmpty { null },
            "textDirection" to if (locale.layoutDirection == LayoutDirection.RTL) { "rtl" } else { "ltr" }
          )
        )
      } catch (e: Exception) {
        // warn about the problematic locale
        // we don't append the problematic locale to the list
        Log.w("expo-localization", "Failed to get locale for index $i", e)
      }
    }
    return locales
  }
}
