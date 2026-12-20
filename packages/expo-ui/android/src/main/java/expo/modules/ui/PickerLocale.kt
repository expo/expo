package expo.modules.ui

import android.content.Context
import android.content.ContextWrapper
import android.content.res.Configuration
import android.content.res.Resources
import android.text.TextUtils
import android.view.View
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerFormatter
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.unit.LayoutDirection
import java.util.Locale

// Takes a BCP 47 tag ("fr-FR") or a locale identifier ("fr_FR"), as iOS and the community
// DateTimePicker use. Returns `null` for a `null` or blank tag.
internal fun parseLocaleTag(tag: String?): Locale? =
  tag?.takeIf { it.isNotBlank() }?.let { Locale.forLanguageTag(it.replace('_', '-')) }

/**
 * Returns the locale a picker formats its calendar with: the one named by the BCP 47 [tag], or the
 * configuration's locale when [tag] is `null` or blank.
 */
@Composable
internal fun rememberPickerLocale(tag: String?): Locale {
  val override = remember(tag) { parseLocaleTag(tag) }
  return override ?: LocalConfiguration.current.locales[0]
}

/**
 * Runs [content] in the language of the BCP 47 [tag] instead of the device's. Material reads its
 * strings from the configuration and resources, so this provides a configuration, context and
 * resources for that locale, and the locale's layout direction.
 *
 * Material formats the headline date with `LocalLocale`, which comes from the view and has no public
 * provider. Pass the formatter from [rememberPickerDateFormatter] to the picker for that.
 *
 * A dialog's window provides its own configuration and context, which hide the ones provided around
 * it. Wrap both the dialog, so its window takes the layout direction, and each of its slots.
 */
@Composable
internal fun ProvidePickerLocale(tag: String?, content: @Composable () -> Unit) {
  val locale = remember(tag) { parseLocaleTag(tag) }
  if (locale == null) {
    content()
    return
  }
  val context = LocalContext.current
  val base = LocalConfiguration.current
  val configuration = remember(base, locale) {
    Configuration(base).apply {
      setLocale(locale)
      setLayoutDirection(locale)
    }
  }
  val localized = remember(context, configuration) { LocalizedContext(context, configuration) }
  val layoutDirection = if (TextUtils.getLayoutDirectionFromLocale(locale) == View.LAYOUT_DIRECTION_RTL) {
    LayoutDirection.Rtl
  } else {
    LayoutDirection.Ltr
  }
  CompositionLocalProvider(
    LocalContext provides localized,
    LocalResources provides localized.resources,
    LocalConfiguration provides configuration,
    LocalLayoutDirection provides layoutDirection,
    content = content
  )
}

/**
 * Returns the date formatter for a picker: Material's default one, which formats dates in the
 * locale Material passes, or, for a [tag], one that formats them in that locale instead.
 */
@Composable
internal fun rememberPickerDateFormatter(tag: String?): DatePickerFormatter {
  val locale = remember(tag) { parseLocaleTag(tag) }
  return remember(locale) {
    locale?.let { LocaleDatePickerFormatter(it) } ?: DatePickerDefaults.dateFormatter()
  }
}

// Material passes `LocalLocale`, the view's locale, to the formatter. Keeps Material's formats and
// headline, and replaces only that locale.
private class LocaleDatePickerFormatter(
  private val locale: Locale,
  private val base: DatePickerFormatter = DatePickerDefaults.dateFormatter()
) : DatePickerFormatter {
  override fun formatMonthYear(monthMillis: Long?, locale: Locale): String? =
    base.formatMonthYear(monthMillis, this.locale)

  override fun formatDate(dateMillis: Long?, locale: Locale, forContentDescription: Boolean): String? =
    base.formatDate(dateMillis, this.locale, forContentDescription)
}

// Keeps the base context, so lookups of the activity still work, and replaces only its resources.
private class LocalizedContext(base: Context, configuration: Configuration) : ContextWrapper(base) {
  private val localizedResources: Resources = base.createConfigurationContext(configuration).resources

  override fun getResources(): Resources = localizedResources
}
