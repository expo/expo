package expo.modules.ui

import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePickerColors
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DatePickerFormatter
import androidx.compose.material3.DateRangePicker
import androidx.compose.material3.DateRangePickerState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import expo.modules.kotlin.views.OptimizedComposeProps
import java.util.Date
import android.graphics.Color as AndroidColor

@OptimizedRecord
data class DateRangePickerResult(
  @Field
  val start: Long?,
  @Field
  val end: Long?
) : Record

@OptimizedComposeProps
data class DateRangePickerProps(
  val initialStartDate: Long? = null,
  val initialEndDate: Long? = null,
  val variant: Variant = Variant.PICKER,
  val showVariantToggle: Boolean = true,
  val showTitle: Boolean = true,
  val showHeadline: Boolean = true,
  val color: AndroidColor? = null,
  val elementColors: DateTimePickerColorOverrides = DateTimePickerColorOverrides(),
  val selectableDates: SelectableDatesRecord? = null,
  val locale: String? = null,
  val modifiers: ModifierList = emptyList()
) : ComposeProps

@OptimizedComposeProps
data class DateRangePickerDialogProps(
  val initialStartDate: Long? = null,
  val initialEndDate: Long? = null,
  val variant: Variant = Variant.PICKER,
  val showVariantToggle: Boolean = true,
  val showTitle: Boolean = true,
  val showHeadline: Boolean = true,
  val confirmButtonLabel: String? = null,
  val dismissButtonLabel: String? = null,
  val color: AndroidColor? = null,
  val elementColors: DateTimePickerColorOverrides = DateTimePickerColorOverrides(),
  val selectableDates: SelectableDatesRecord? = null,
  val locale: String? = null
) : ComposeProps

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun rememberDateRangePickerState(
  initialStartDate: Long?,
  initialEndDate: Long?,
  variant: Variant,
  selectableDatesRecord: SelectableDatesRecord?,
  localeTag: String?
): DateRangePickerState {
  val locale = rememberPickerLocale(localeTag)
  val displayMode = variant.toDisplayMode()
  val selectableDates = rememberSelectableDates(selectableDatesRecord)
  val fallbackDate = remember { Date().time }
  val initialDisplayedMonth = initialStartDate ?: fallbackDate
  val yearRange = rememberDatePickerYearRange(
    selectableDatesRecord,
    initialDisplayedMonth,
    initialEndDate
  )

  val state = remember(locale, displayMode, selectableDates, yearRange) {
    DateRangePickerState(
      locale = locale,
      initialSelectedStartDateMillis = initialStartDate,
      initialSelectedEndDateMillis = initialEndDate,
      initialDisplayedMonthMillis = initialDisplayedMonth,
      yearRange = yearRange,
      initialDisplayMode = displayMode,
      selectableDates = selectableDates
    )
  }

  LaunchedEffect(state, initialStartDate, initialEndDate) {
    if (state.selectedStartDateMillis != initialStartDate || state.selectedEndDateMillis != initialEndDate) {
      try {
        state.setSelection(initialStartDate, initialEndDate)
      } catch (e: IllegalArgumentException) {
        // Material 3 rejects a range outside the year range or an end date before the start date.
      }
    }
  }

  return state
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ExpoDateRangePickerDialogContent(
  props: DateRangePickerDialogProps,
  onDateRangeSelected: (DateRangePickerResult) -> Unit,
  onDismissRequest: () -> Unit
) {
  val state = rememberDateRangePickerState(
    props.initialStartDate,
    props.initialEndDate,
    props.variant,
    props.selectableDates,
    props.locale
  )
  val colors = buildDatePickerColors(props.elementColors, props.color.composeOrNull, DatePickerDefaults.colors())
  val dateFormatter = rememberPickerDateFormatter(props.locale)
  val buttonColors = props.color.composeOrNull
    ?.let { ButtonDefaults.textButtonColors(contentColor = it) } ?: ButtonDefaults.textButtonColors()

  ProvidePickerLocale(props.locale) {
    DatePickerDialog(
      onDismissRequest = { onDismissRequest() },
      confirmButton = {
        ProvidePickerLocale(props.locale) {
          TextButton(
            onClick = {
              onDateRangeSelected(
                DateRangePickerResult(
                  start = state.selectedStartDateMillis,
                  end = state.selectedEndDateMillis
                )
              )
            },
            enabled = state.selectedStartDateMillis != null && state.selectedEndDateMillis != null,
            colors = buttonColors
          ) {
            Text(props.confirmButtonLabel ?: stringResource(android.R.string.ok))
          }
        }
      },
      dismissButton = {
        ProvidePickerLocale(props.locale) {
          TextButton(onClick = { onDismissRequest() }, colors = buttonColors) {
            Text(props.dismissButtonLabel ?: stringResource(android.R.string.cancel))
          }
        }
      },
      colors = colors
    ) {
      val displayMode = state.displayMode
      ApplyDatePickerDialogKeyboardBehavior(displayMode)

      ProvidePickerLocale(props.locale) {
        CompositionLocalProvider(LocalContentColor provides colors.navigationContentColor) {
          MaterialDateRangePicker(
            state = state,
            showModeToggle = props.showVariantToggle,
            showTitle = props.showTitle,
            showHeadline = props.showHeadline,
            colors = colors,
            dateFormatter = dateFormatter
          )
        }
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FunctionalComposableScope.DateRangePickerContent(
  props: DateRangePickerProps,
  onDateRangeSelected: (DateRangePickerResult) -> Unit
) {
  val modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  val state = rememberDateRangePickerState(
    props.initialStartDate,
    props.initialEndDate,
    props.variant,
    props.selectableDates,
    props.locale
  )

  LaunchedEffect(state.selectedStartDateMillis, state.selectedEndDateMillis) {
    onDateRangeSelected(
      DateRangePickerResult(
        start = state.selectedStartDateMillis,
        end = state.selectedEndDateMillis
      )
    )
  }

  val colors = buildDatePickerColors(props.elementColors, props.color.composeOrNull)
  val dateFormatter = rememberPickerDateFormatter(props.locale)
  ProvidePickerLocale(props.locale) {
    CompositionLocalProvider(LocalContentColor provides colors.navigationContentColor) {
      MaterialDateRangePicker(
        modifier = modifier,
        state = state,
        showModeToggle = props.showVariantToggle,
        showTitle = props.showTitle,
        showHeadline = props.showHeadline,
        colors = colors,
        dateFormatter = dateFormatter
      )
    }
  }
}

// See MaterialDatePicker: branching keeps Material 3's own default title and headline slots.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MaterialDateRangePicker(
  modifier: Modifier = Modifier,
  state: DateRangePickerState,
  showModeToggle: Boolean,
  showTitle: Boolean,
  showHeadline: Boolean,
  colors: DatePickerColors,
  dateFormatter: DatePickerFormatter
) {
  when {
    showTitle && showHeadline ->
      DateRangePicker(state = state, modifier = modifier, dateFormatter = dateFormatter, colors = colors, showModeToggle = showModeToggle)
    showTitle ->
      DateRangePicker(state = state, modifier = modifier, dateFormatter = dateFormatter, colors = colors, headline = null, showModeToggle = showModeToggle)
    showHeadline ->
      DateRangePicker(state = state, modifier = modifier, dateFormatter = dateFormatter, colors = colors, title = null, showModeToggle = showModeToggle)
    else ->
      DateRangePicker(state = state, modifier = modifier, dateFormatter = dateFormatter, colors = colors, title = null, headline = null, showModeToggle = showModeToggle)
  }
}
