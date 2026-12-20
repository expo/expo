package expo.modules.ui

import androidx.compose.material3.AlertDialog
import androidx.compose.ui.res.stringResource
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerColors
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DatePickerFormatter
import androidx.compose.material3.DatePickerState
import androidx.compose.material3.DisplayMode
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimeInput
import androidx.compose.material3.TimeInputColors
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerDefaults
import androidx.compose.material3.TimePickerDialogDefaults
import androidx.compose.material3.TimePickerDisplayMode
import androidx.compose.material3.TimePickerLayoutType
import androidx.compose.material3.TimePickerState
import androidx.compose.material3.isInputValid
import android.text.format.DateFormat
import android.view.WindowManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogWindowProvider
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.types.Enumerable
import expo.modules.kotlin.views.ComposeProps
import expo.modules.kotlin.views.FunctionalComposableScope
import java.util.Calendar
import java.util.Date
import android.graphics.Color as AndroidColor
import expo.modules.kotlin.types.OptimizedRecord
import expo.modules.kotlin.views.OptimizedComposeProps

@OptimizedRecord
data class DatePickerResult(
  @Field
  val date: Long?
) : Record

enum class DisplayedComponents(val value: String) : Enumerable {
  DATE("date"),
  HOUR_AND_MINUTE("hourAndMinute"),
  DATE_AND_TIME("dateAndTime") // for alignment with JS, not supported at the moment
}

enum class Variant(val value: String) : Enumerable {
  PICKER("picker"),
  INPUT("input");

  @OptIn(ExperimentalMaterial3Api::class)
  fun toDisplayMode(): DisplayMode {
    return when (this) {
      PICKER -> DisplayMode.Picker
      INPUT -> DisplayMode.Input
    }
  }
}

@OptimizedRecord
class DateTimePickerColorOverrides : Record {
  // DatePicker colors
  @Field val containerColor: AndroidColor? = null

  @Field val titleContentColor: AndroidColor? = null

  @Field val headlineContentColor: AndroidColor? = null

  @Field val weekdayContentColor: AndroidColor? = null

  @Field val subheadContentColor: AndroidColor? = null

  @Field val navigationContentColor: AndroidColor? = null

  @Field val yearContentColor: AndroidColor? = null

  @Field val disabledYearContentColor: AndroidColor? = null

  @Field val currentYearContentColor: AndroidColor? = null

  @Field val selectedYearContentColor: AndroidColor? = null

  @Field val disabledSelectedYearContentColor: AndroidColor? = null

  @Field val selectedYearContainerColor: AndroidColor? = null

  @Field val disabledSelectedYearContainerColor: AndroidColor? = null

  @Field val dayContentColor: AndroidColor? = null

  @Field val disabledDayContentColor: AndroidColor? = null

  @Field val selectedDayContentColor: AndroidColor? = null

  @Field val disabledSelectedDayContentColor: AndroidColor? = null

  @Field val selectedDayContainerColor: AndroidColor? = null

  @Field val disabledSelectedDayContainerColor: AndroidColor? = null

  @Field val todayContentColor: AndroidColor? = null

  @Field val todayDateBorderColor: AndroidColor? = null

  @Field val dayInSelectionRangeContentColor: AndroidColor? = null

  @Field val dayInSelectionRangeContainerColor: AndroidColor? = null

  @Field val dividerColor: AndroidColor? = null

  // TimePicker colors
  @Field val clockDialColor: AndroidColor? = null

  @Field val clockDialSelectedContentColor: AndroidColor? = null

  @Field val clockDialContentColor: AndroidColor? = null

  @Field val clockDialUnselectedContentColor: AndroidColor? = null

  @Field val selectorColor: AndroidColor? = null

  @Field val periodSelectorBorderColor: AndroidColor? = null

  @Field val periodSelectorSelectedContainerColor: AndroidColor? = null

  @Field val periodSelectorContainerColor: AndroidColor? = null

  @Field val periodSelectorUnselectedContainerColor: AndroidColor? = null

  @Field val periodSelectorSelectedContentColor: AndroidColor? = null

  @Field val periodSelectorContentColor: AndroidColor? = null

  @Field val periodSelectorUnselectedContentColor: AndroidColor? = null

  @Field val timeSelectorSelectedContainerColor: AndroidColor? = null

  @Field val timeSelectorContainerColor: AndroidColor? = null

  @Field val timeSelectorUnselectedContainerColor: AndroidColor? = null

  @Field val timeSelectorSelectedContentColor: AndroidColor? = null

  @Field val timeSelectorContentColor: AndroidColor? = null

  @Field val timeSelectorUnselectedContentColor: AndroidColor? = null
}

@OptimizedRecord
class SelectableDatesRecord : Record {
  @Field val start: Long? = null

  @Field val end: Long? = null
}

@OptimizedComposeProps
data class DateTimePickerProps(
  val initialDate: Long? = null,
  val variant: Variant = Variant.PICKER,
  val displayedComponents: DisplayedComponents = DisplayedComponents.DATE,
  val showVariantToggle: Boolean = true,
  val showTitle: Boolean = true,
  val showHeadline: Boolean = true,
  val is24Hour: Boolean? = null,
  val color: AndroidColor? = null,
  val elementColors: DateTimePickerColorOverrides = DateTimePickerColorOverrides(),
  val selectableDates: SelectableDatesRecord? = null,
  val locale: String? = null,
  val modifiers: ModifierList = emptyList()
) : ComposeProps

@OptimizedComposeProps
data class DatePickerDialogProps(
  val initialDate: Long? = null,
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

@OptimizedComposeProps
data class TimePickerDialogProps(
  val initialDate: Long? = null,
  val variant: Variant = Variant.PICKER,
  val showVariantToggle: Boolean = false,
  val is24Hour: Boolean? = null,
  val confirmButtonLabel: String? = null,
  val dismissButtonLabel: String? = null,
  val color: AndroidColor? = null,
  val elementColors: DateTimePickerColorOverrides = DateTimePickerColorOverrides()
) : ComposeProps

private fun toUtcDayMillis(localMillis: Long): Long {
  val cal = Calendar.getInstance()
  cal.timeInMillis = localMillis
  val utcCal = Calendar.getInstance(java.util.TimeZone.getTimeZone("UTC"))
  utcCal.set(cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH), 0, 0, 0)
  utcCal.set(Calendar.MILLISECOND, 0)
  return utcCal.timeInMillis
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun rememberSelectableDates(selectableDatesRecord: SelectableDatesRecord?): SelectableDates {
  val start = selectableDatesRecord?.start
  val end = selectableDatesRecord?.end
  return remember(start, end) {
    if (start != null || end != null) {
      val startUtcDayMillis = start?.let { toUtcDayMillis(it) }
      val endUtcDayMillis = end?.let { toUtcDayMillis(it) }

      val startYear = start?.let {
        val cal = Calendar.getInstance()
        cal.timeInMillis = it
        cal.get(Calendar.YEAR)
      }
      val endYear = end?.let {
        val cal = Calendar.getInstance()
        cal.timeInMillis = it
        cal.get(Calendar.YEAR)
      }

      object : SelectableDates {
        override fun isSelectableDate(utcTimeMillis: Long): Boolean {
          if (startUtcDayMillis != null && utcTimeMillis < startUtcDayMillis) {
            return false
          }
          if (endUtcDayMillis != null && utcTimeMillis > endUtcDayMillis) {
            return false
          }
          return true
        }

        override fun isSelectableYear(year: Int): Boolean {
          if (startYear != null && year < startYear) {
            return false
          }
          if (endYear != null && year > endYear) {
            return false
          }
          return true
        }
      }
    } else {
      DatePickerDefaults.AllDates
    }
  }
}

// `selectableDates` only greys out unselectable cells; the calendar's actual extent (months list,
// year grid, range content description) comes from `yearRange`. Derive it from min/max so the
// picker reflects the constraints instead of always spanning the 1900..2100 default.
// https://github.com/expo/expo/issues/47206
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun rememberDatePickerYearRange(
  selectableDatesRecord: SelectableDatesRecord?,
  initialDateMillis: Long,
  initialEndDateMillis: Long? = null
): IntRange {
  val start = selectableDatesRecord?.start
  val end = selectableDatesRecord?.end
  return remember(start, end, initialDateMillis, initialEndDateMillis) {
    val defaults = DatePickerDefaults.YearRange
    val yearOf = { millis: Long ->
      Calendar.getInstance().apply { timeInMillis = millis }.get(Calendar.YEAR)
    }
    val startYear = start?.let(yearOf) ?: defaults.first
    val endYear = end?.let(yearOf) ?: defaults.last
    // Keep the initially selected/displayed year inside the range so Material3 doesn't discard the
    // selection
    val initialStartYear = yearOf(initialDateMillis)
    val initialEndYear = initialEndDateMillis?.let(yearOf) ?: initialStartYear
    minOf(startYear, initialStartYear, initialEndYear)..maxOf(endYear, initialStartYear, initialEndYear)
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun buildDatePickerColors(
  elementColors: DateTimePickerColorOverrides = DateTimePickerColorOverrides(),
  colorProp: androidx.compose.ui.graphics.Color? = null,
  defaults: androidx.compose.material3.DatePickerColors = DatePickerDefaults.colors()
): androidx.compose.material3.DatePickerColors {
  return defaults.copy(
    containerColor = elementColors.containerColor.composeOrNull ?: defaults.containerColor,
    titleContentColor = elementColors.titleContentColor.composeOrNull ?: colorProp ?: defaults.titleContentColor,
    headlineContentColor = elementColors.headlineContentColor.composeOrNull ?: colorProp ?: defaults.headlineContentColor,
    weekdayContentColor = elementColors.weekdayContentColor.composeOrNull ?: defaults.weekdayContentColor,
    subheadContentColor = elementColors.subheadContentColor.composeOrNull ?: defaults.subheadContentColor,
    navigationContentColor = elementColors.navigationContentColor.composeOrNull ?: defaults.navigationContentColor,
    yearContentColor = elementColors.yearContentColor.composeOrNull ?: defaults.yearContentColor,
    disabledYearContentColor = elementColors.disabledYearContentColor.composeOrNull ?: defaults.disabledYearContentColor,
    currentYearContentColor = elementColors.currentYearContentColor.composeOrNull ?: defaults.currentYearContentColor,
    selectedYearContentColor = elementColors.selectedYearContentColor.composeOrNull ?: defaults.selectedYearContentColor,
    disabledSelectedYearContentColor = elementColors.disabledSelectedYearContentColor.composeOrNull ?: defaults.disabledSelectedYearContentColor,
    selectedYearContainerColor = elementColors.selectedYearContainerColor.composeOrNull ?: defaults.selectedYearContainerColor,
    disabledSelectedYearContainerColor = elementColors.disabledSelectedYearContainerColor.composeOrNull ?: defaults.disabledSelectedYearContainerColor,
    dayContentColor = elementColors.dayContentColor.composeOrNull ?: defaults.dayContentColor,
    disabledDayContentColor = elementColors.disabledDayContentColor.composeOrNull ?: defaults.disabledDayContentColor,
    selectedDayContentColor = elementColors.selectedDayContentColor.composeOrNull ?: defaults.selectedDayContentColor,
    disabledSelectedDayContentColor = elementColors.disabledSelectedDayContentColor.composeOrNull ?: defaults.disabledSelectedDayContentColor,
    selectedDayContainerColor = elementColors.selectedDayContainerColor.composeOrNull ?: colorProp ?: defaults.selectedDayContainerColor,
    disabledSelectedDayContainerColor = elementColors.disabledSelectedDayContainerColor.composeOrNull ?: defaults.disabledSelectedDayContainerColor,
    todayContentColor = elementColors.todayContentColor.composeOrNull ?: defaults.todayContentColor,
    todayDateBorderColor = elementColors.todayDateBorderColor.composeOrNull ?: colorProp ?: defaults.todayDateBorderColor,
    dayInSelectionRangeContentColor = elementColors.dayInSelectionRangeContentColor.composeOrNull ?: defaults.dayInSelectionRangeContentColor,
    dayInSelectionRangeContainerColor = elementColors.dayInSelectionRangeContainerColor.composeOrNull ?: defaults.dayInSelectionRangeContainerColor,
    dividerColor = elementColors.dividerColor.composeOrNull ?: defaults.dividerColor
  )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun buildTimePickerColors(
  elementColors: DateTimePickerColorOverrides = DateTimePickerColorOverrides(),
  colorProp: androidx.compose.ui.graphics.Color? = null,
  defaults: androidx.compose.material3.TimePickerColors = TimePickerDefaults.colors()
): androidx.compose.material3.TimePickerColors {
  return defaults.copy(
    containerColor = elementColors.containerColor.composeOrNull ?: defaults.containerColor,
    clockDialColor = elementColors.clockDialColor.composeOrNull ?: colorProp?.copy(alpha = 0.3f) ?: defaults.clockDialColor,
    clockDialSelectedContentColor = elementColors.clockDialSelectedContentColor.composeOrNull ?: defaults.clockDialSelectedContentColor,
    clockDialContentColor = (elementColors.clockDialContentColor ?: elementColors.clockDialUnselectedContentColor).composeOrNull ?: defaults.clockDialContentColor,
    selectorColor = elementColors.selectorColor.composeOrNull ?: colorProp ?: defaults.selectorColor,
    periodSelectorBorderColor = elementColors.periodSelectorBorderColor.composeOrNull ?: defaults.periodSelectorBorderColor,
    periodSelectorSelectedContainerColor = elementColors.periodSelectorSelectedContainerColor.composeOrNull ?: defaults.periodSelectorSelectedContainerColor,
    periodSelectorContainerColor = (elementColors.periodSelectorContainerColor ?: elementColors.periodSelectorUnselectedContainerColor).composeOrNull ?: defaults.periodSelectorContainerColor,
    periodSelectorSelectedContentColor = elementColors.periodSelectorSelectedContentColor.composeOrNull ?: defaults.periodSelectorSelectedContentColor,
    periodSelectorContentColor = (elementColors.periodSelectorContentColor ?: elementColors.periodSelectorUnselectedContentColor).composeOrNull ?: defaults.periodSelectorContentColor,
    timeSelectorSelectedContainerColor = elementColors.timeSelectorSelectedContainerColor.composeOrNull ?: colorProp ?: defaults.timeSelectorSelectedContainerColor,
    timeSelectorContainerColor = (elementColors.timeSelectorContainerColor ?: elementColors.timeSelectorUnselectedContainerColor).composeOrNull ?: defaults.timeSelectorContainerColor,
    timeSelectorSelectedContentColor = elementColors.timeSelectorSelectedContentColor.composeOrNull ?: defaults.timeSelectorSelectedContentColor,
    timeSelectorContentColor = (elementColors.timeSelectorContentColor ?: elementColors.timeSelectorUnselectedContentColor).composeOrNull ?: defaults.timeSelectorContentColor
  )
}

// Material 3 keeps its `TimePickerColors` to `TimeInputColors` conversion internal. This copies it.
@Composable
private fun androidx.compose.material3.TimePickerColors.toTimeInputColors(): TimeInputColors {
  return TimeInputColors(
    containerColor = containerColor,
    periodSelectorBorderColor = periodSelectorBorderColor,
    periodSelectorSelectedContainerColor = periodSelectorSelectedContainerColor,
    periodSelectorContainerColor = periodSelectorContainerColor,
    periodSelectorSelectedContentColor = periodSelectorSelectedContentColor,
    periodSelectorContentColor = periodSelectorContentColor,
    timeTextFieldColors = OutlinedTextFieldDefaults.colors(
      focusedContainerColor = timeSelectorSelectedContainerColor,
      unfocusedContainerColor = timeSelectorContainerColor,
      focusedTextColor = timeSelectorSelectedContentColor,
      unfocusedTextColor = timeSelectorContentColor
    )
  )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ApplyDatePickerDialogKeyboardBehavior(displayMode: DisplayMode) {
  val view = LocalView.current
  val keyboardController = LocalSoftwareKeyboardController.current
  val originalSoftInputMode = remember(view) {
    (view.parent as? DialogWindowProvider)?.window?.attributes?.softInputMode
  }
  SideEffect {
    val window = (view.parent as? DialogWindowProvider)?.window ?: return@SideEffect
    if (displayMode == DisplayMode.Picker) {
      window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING)
      keyboardController?.hide()
    } else if (originalSoftInputMode != null) {
      window.setSoftInputMode(originalSoftInputMode)
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ExpoDatePickerDialogContent(props: DatePickerDialogProps, onDateSelected: (DatePickerResult) -> Unit, onDismissRequest: () -> Unit) {
  val locale = rememberPickerLocale(props.locale)
  val variant = props.variant.toDisplayMode()
  val selectableDates = rememberSelectableDates(props.selectableDates)
  val fallbackDate = remember { Date().time }
  val initialDate = props.initialDate ?: fallbackDate
  val yearRange = rememberDatePickerYearRange(props.selectableDates, initialDate)

  val state = remember(locale, variant, initialDate, selectableDates, yearRange) {
    DatePickerState(
      initialDisplayMode = variant,
      locale = locale,
      initialSelectedDateMillis = props.initialDate,
      initialDisplayedMonthMillis = initialDate,
      yearRange = yearRange,
      selectableDates = selectableDates
    )
  }

  val colors = buildDatePickerColors(props.elementColors, props.color.composeOrNull, DatePickerDefaults.colors())
  val dateFormatter = rememberPickerDateFormatter(props.locale)
  val buttonColors = props.color.composeOrNull
    ?.let { ButtonDefaults.textButtonColors(contentColor = it) } ?: ButtonDefaults.textButtonColors()

  ProvidePickerLocale(props.locale) {
    DatePickerDialog(
      onDismissRequest = { onDismissRequest() },
      confirmButton = {
        ProvidePickerLocale(props.locale) {
          TextButton(onClick = { onDateSelected(DatePickerResult(date = state.selectedDateMillis)) }, enabled = state.selectedDateMillis != null, colors = buttonColors) {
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
        // Material3's year-selector chevron tints from the ambient LocalContentColor (which defaults to
        // black), not `navigationContentColor`; bind the local so the chevron honors the navigation color.
        CompositionLocalProvider(LocalContentColor provides colors.navigationContentColor) {
          MaterialDatePicker(
            modifier = if (displayMode == DisplayMode.Picker) {
              Modifier.wrapContentHeight(align = Alignment.Top, unbounded = true)
            } else {
              Modifier
            },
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
fun ExpoTimePickerDialogContent(props: TimePickerDialogProps, onDateSelected: (DatePickerResult) -> Unit, onDismissRequest: () -> Unit) {
  val initialDate = props.initialDate
  val is24Hour = props.is24Hour ?: DateFormat.is24HourFormat(LocalContext.current)

  val state = remember(initialDate, is24Hour) {
    val cal = Calendar.getInstance()
    if (initialDate != null) {
      cal.timeInMillis = initialDate
    }
    TimePickerState(
      initialHour = cal.get(Calendar.HOUR_OF_DAY),
      initialMinute = cal.get(Calendar.MINUTE),
      is24Hour = is24Hour
    )
  }

  val timePickerColors = buildTimePickerColors(props.elementColors, props.color.composeOrNull, TimePickerDefaults.colors())
  val buttonColors = props.color.composeOrNull
    ?.let { ButtonDefaults.textButtonColors(contentColor = it) } ?: ButtonDefaults.textButtonColors()

  var displayMode by remember(props.variant) {
    mutableStateOf(
      if (props.variant == Variant.INPUT) {
        TimePickerDisplayMode.Input
      } else {
        TimePickerDisplayMode.Picker
      }
    )
  }

  val confirmButton = @Composable { enabled: Boolean ->
    TextButton(onClick = {
      val cal = Calendar.getInstance()
      if (initialDate != null) {
        cal.timeInMillis = initialDate
      }
      cal.set(Calendar.HOUR_OF_DAY, state.hour)
      cal.set(Calendar.MINUTE, state.minute)
      onDateSelected(DatePickerResult(date = cal.time.time))
    }, enabled = enabled, colors = buttonColors) {
      Text(props.confirmButtonLabel ?: stringResource(android.R.string.ok))
    }
  }
  val dismissButton = @Composable {
    TextButton(onClick = { onDismissRequest() }, colors = buttonColors) {
      Text(props.dismissButtonLabel ?: stringResource(android.R.string.cancel))
    }
  }

  AlertDialog(
    onDismissRequest = { onDismissRequest() },
    confirmButton = {
      if (props.showVariantToggle) {
        // `AlertDialog` has no slot for the toggle, so one row holds all the buttons.
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(8.dp),
          verticalAlignment = Alignment.CenterVertically
        ) {
          TimePickerDialogDefaults.DisplayModeToggle(
            onDisplayModeChange = {
              if (displayMode == TimePickerDisplayMode.Input) {
                // Drop invalid typed text, so the fields show the dial's time when the user comes back.
                state.hourInput = state.hour
                state.minuteInput = state.minute
                displayMode = TimePickerDisplayMode.Picker
              } else {
                displayMode = TimePickerDisplayMode.Input
              }
            },
            displayMode = displayMode
          )
          Spacer(Modifier.weight(1f))
          dismissButton()
          // `state.hour` keeps the last valid hour while the typed hour is invalid.
          confirmButton(displayMode == TimePickerDisplayMode.Picker || state.isInputValid)
        }
      } else {
        confirmButton(true)
      }
    },
    dismissButton = if (props.showVariantToggle) {
      null
    } else {
      dismissButton
    },
    containerColor = timePickerColors.containerColor,
    text = {
      if (displayMode == TimePickerDisplayMode.Input) {
        TimeInput(state = state, colors = timePickerColors.toTimeInputColors())
      } else {
        TimePicker(
          state = state,
          layoutType = TimePickerLayoutType.Vertical,
          colors = timePickerColors
        )
      }
    }
  )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FunctionalComposableScope.DateTimePickerContent(props: DateTimePickerProps, onDateSelected: (DatePickerResult) -> Unit) {
  val modifier = ModifierRegistry.applyModifiers(props.modifiers, appContext, composableScope, globalEventDispatcher)
  if (props.displayedComponents == DisplayedComponents.HOUR_AND_MINUTE) {
    ExpoTimePicker(props = props, modifier = modifier) {
      onDateSelected(it)
    }
  } else {
    ExpoDatePicker(props = props, modifier = modifier) {
      onDateSelected(it)
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ExpoDatePicker(modifier: Modifier = Modifier, props: DateTimePickerProps, onDateSelected: (DatePickerResult) -> Unit) {
  val locale = rememberPickerLocale(props.locale)
  val variant = props.variant.toDisplayMode()
  val fallbackDate = remember { Date().time }
  val initialDate = props.initialDate ?: fallbackDate
  val selectableDates = rememberSelectableDates(props.selectableDates)
  val yearRange = rememberDatePickerYearRange(props.selectableDates, initialDate)

  val state = remember(locale, variant, initialDate, selectableDates, yearRange) {
    DatePickerState(
      initialDisplayMode = variant,
      locale = locale,
      initialSelectedDateMillis = initialDate,
      initialDisplayedMonthMillis = initialDate,
      yearRange = yearRange,
      selectableDates = selectableDates
    )
  }

  LaunchedEffect(state.selectedDateMillis) {
    onDateSelected(DatePickerResult(date = state.selectedDateMillis))
  }

  val colors = buildDatePickerColors(props.elementColors, props.color.composeOrNull)
  val dateFormatter = rememberPickerDateFormatter(props.locale)

  ProvidePickerLocale(props.locale) {
    // Material3's year-selector chevron tints from the ambient LocalContentColor (which defaults to
    // black), not `navigationContentColor`; bind the local so the chevron honors the navigation color.
    CompositionLocalProvider(LocalContentColor provides colors.navigationContentColor) {
      MaterialDatePicker(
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

// Material 3 hides the title or headline when its slot is `null`. Its default slots pad themselves
// with private constants, so branch on the call instead of copying them, keeping the defaults exact.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MaterialDatePicker(
  modifier: Modifier = Modifier,
  state: DatePickerState,
  showModeToggle: Boolean,
  showTitle: Boolean,
  showHeadline: Boolean,
  colors: DatePickerColors,
  dateFormatter: DatePickerFormatter
) {
  when {
    showTitle && showHeadline ->
      DatePicker(state = state, modifier = modifier, dateFormatter = dateFormatter, colors = colors, showModeToggle = showModeToggle)
    showTitle ->
      DatePicker(state = state, modifier = modifier, dateFormatter = dateFormatter, colors = colors, headline = null, showModeToggle = showModeToggle)
    showHeadline ->
      DatePicker(state = state, modifier = modifier, dateFormatter = dateFormatter, colors = colors, title = null, showModeToggle = showModeToggle)
    else ->
      DatePicker(state = state, modifier = modifier, dateFormatter = dateFormatter, colors = colors, title = null, headline = null, showModeToggle = showModeToggle)
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ExpoTimePicker(modifier: Modifier = Modifier, props: DateTimePickerProps, onDateSelected: (DatePickerResult) -> Unit) {
  val initialDate = props.initialDate
  val is24Hour = props.is24Hour ?: DateFormat.is24HourFormat(LocalContext.current)

  val state = remember(initialDate, is24Hour) {
    val cal = Calendar.getInstance()
    cal.isLenient = false
    if (initialDate != null) {
      cal.timeInMillis = initialDate
    }
    TimePickerState(
      initialHour = cal.get(Calendar.HOUR_OF_DAY),
      initialMinute = cal.get(Calendar.MINUTE),
      is24Hour = is24Hour
    )
  }

  LaunchedEffect(state.hour, state.minute) {
    val cal = Calendar.getInstance()
    cal.isLenient = false
    if (initialDate != null) {
      cal.timeInMillis = initialDate
    }
    cal.set(Calendar.HOUR_OF_DAY, state.hour)
    cal.set(Calendar.MINUTE, state.minute)
    onDateSelected(DatePickerResult(date = cal.time.time))
  }

  val colors = buildTimePickerColors(props.elementColors, props.color.composeOrNull)
  if (props.variant == Variant.INPUT) {
    TimeInput(modifier = modifier, state = state, colors = colors.toTimeInputColors())
  } else {
    TimePicker(
      modifier = modifier,
      state = state,
      layoutType = TimePickerLayoutType.Vertical,
      colors = colors
    )
  }
}
