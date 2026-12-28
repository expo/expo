import { requireNativeView } from 'expo';
import { type ColorValue } from 'react-native';

import type { ModifierConfig, ViewEvent } from '../../types';
import { createViewModifierEventListener } from '../modifiers/utils';

export type AndroidVariant = 'picker' | 'input';

export type DisplayedComponents = 'date' | 'hourAndMinute' | 'dateAndTime';

/**
 * The date range reported by `DateRangePicker` and `DateRangePickerDialog`.
 */
export type DateRangeSelection = {
  /**
   * The selected start date, or `null` when no start date is selected.
   */
  start: Date | null;
  /**
   * The selected end date, or `null` until the user selects the second date of the range.
   */
  end: Date | null;
};

/**
 * Color overrides for the Material 3 DatePicker component.
 * All properties are optional — unset values use Material 3 theme defaults.
 */
export type DatePickerElementColors = {
  /** The background color of the date picker. */
  containerColor?: ColorValue;
  /** The color used for the date picker's title. */
  titleContentColor?: ColorValue;
  /** The color used for the date picker's headline. */
  headlineContentColor?: ColorValue;
  /** The color used for the weekday letters (Mon, Tue, etc.). */
  weekdayContentColor?: ColorValue;
  /** The color used for the month and year subhead labels. */
  subheadContentColor?: ColorValue;
  /** The color used for navigation arrows and year selection menu button. */
  navigationContentColor?: ColorValue;
  /** The color used for year item content. */
  yearContentColor?: ColorValue;
  /** The color used for disabled year item content. */
  disabledYearContentColor?: ColorValue;
  /** The color used for the current year content. */
  currentYearContentColor?: ColorValue;
  /** The color used for the selected year content. */
  selectedYearContentColor?: ColorValue;
  /** The color used for a disabled selected year content. */
  disabledSelectedYearContentColor?: ColorValue;
  /** The color used for the selected year container/background. */
  selectedYearContainerColor?: ColorValue;
  /** The color used for a disabled selected year container. */
  disabledSelectedYearContainerColor?: ColorValue;
  /** The color used for day content (number text). */
  dayContentColor?: ColorValue;
  /** The color used for disabled day content. */
  disabledDayContentColor?: ColorValue;
  /** The color used for selected day content. */
  selectedDayContentColor?: ColorValue;
  /** The color used for a disabled selected day content. */
  disabledSelectedDayContentColor?: ColorValue;
  /** The color used for the selected day container/background circle. */
  selectedDayContainerColor?: ColorValue;
  /** The color used for a disabled selected day container. */
  disabledSelectedDayContainerColor?: ColorValue;
  /** The color used for today's date text. */
  todayContentColor?: ColorValue;
  /** The color used for today's date border. */
  todayDateBorderColor?: ColorValue;
  /** The content color for days within a date range selection. */
  dayInSelectionRangeContentColor?: ColorValue;
  /** The container color for days within a date range selection. */
  dayInSelectionRangeContainerColor?: ColorValue;
  /** The color used for divider lines. */
  dividerColor?: ColorValue;
};

/**
 * Color overrides for the Material 3 TimePicker component.
 * All properties are optional — unset values use Material 3 theme defaults.
 */
export type TimePickerElementColors = {
  /** The container/background color of the time picker. */
  containerColor?: ColorValue;
  /** The background color of the clock dial. */
  clockDialColor?: ColorValue;
  /** The color of clock dial numbers when selected or overlapping the selector. */
  clockDialSelectedContentColor?: ColorValue;
  /** The color of clock dial numbers when unselected. */
  clockDialContentColor?: ColorValue;
  /**
   * @deprecated Use `clockDialContentColor` instead.
   */
  clockDialUnselectedContentColor?: ColorValue;
  /** The color of the clock dial selector (hand). */
  selectorColor?: ColorValue;
  /** The border color of the AM/PM period selector. */
  periodSelectorBorderColor?: ColorValue;
  /** The background color of the selected AM/PM period. */
  periodSelectorSelectedContainerColor?: ColorValue;
  /** The background color of the unselected AM/PM period. */
  periodSelectorContainerColor?: ColorValue;
  /**
   * @deprecated Use `periodSelectorContainerColor` instead.
   */
  periodSelectorUnselectedContainerColor?: ColorValue;
  /** The text color of the selected AM/PM period. */
  periodSelectorSelectedContentColor?: ColorValue;
  /** The text color of the unselected AM/PM period. */
  periodSelectorContentColor?: ColorValue;
  /**
   * @deprecated Use `periodSelectorContentColor` instead.
   */
  periodSelectorUnselectedContentColor?: ColorValue;
  /** The background color of the selected hour/minute segment. */
  timeSelectorSelectedContainerColor?: ColorValue;
  /** The background color of the unselected hour/minute segment. */
  timeSelectorContainerColor?: ColorValue;
  /**
   * @deprecated Use `timeSelectorContainerColor` instead.
   */
  timeSelectorUnselectedContainerColor?: ColorValue;
  /** The text color of the selected hour/minute segment. */
  timeSelectorSelectedContentColor?: ColorValue;
  /** The text color of the unselected hour/minute segment. */
  timeSelectorContentColor?: ColorValue;
  /**
   * @deprecated Use `timeSelectorContentColor` instead.
   */
  timeSelectorUnselectedContentColor?: ColorValue;
};

export interface DateTimePickerProps {
  /**
   * The initial date to display on the picker.
   */
  initialDate?: string | null;
  /**
   * Called when the selection changes. The date is `null` when date input is incomplete or invalid.
   */
  onDateSelected?: (date: Date | null) => void;
  /**
   * The variant of the picker, which determines its appearance and behavior.
   * @default 'picker'
   */
  variant?: AndroidVariant;
  /**
   * Show a button to toggle between variants on Android. This prop has no effect when
   * `displayedComponents` is `'hourAndMinute'`, because the Material 3 `TimePicker` and `TimeInput`
   * have no toggle.
   * @default true
   */
  showVariantToggle?: boolean;
  /**
   * Whether the picker shows its title, such as "Select date". When `false`, the picker passes
   * `null` to Material 3's `title` slot. This prop has no effect when `displayedComponents` is
   * `'hourAndMinute'`.
   * @default true
   */
  showTitle?: boolean;
  /**
   * Whether the picker shows its headline, which displays the current selection. When `false`,
   * the picker passes `null` to Material 3's `headline` slot. This prop has no effect when
   * `displayedComponents` is `'hourAndMinute'`.
   * @default true
   */
  showHeadline?: boolean;
  /**
   * The components that the picker should display.
   * On Android, you can have a picker that selects just the date or just the time.
   * `dateAndTime` is only available on iOS and will result in a date picker on Android.
   * On iOS, you can have a picker that selects both date and time.
   * @default 'date'
   */
  displayedComponents?: DisplayedComponents;
  /**
   * The tint color to use on the picker elements.
   * When `elementColors` is not provided, this color is applied to a subset of
   * picker elements (selected day, title, headline, today border for date picker;
   * selector, selected time segment, clock dial for time picker).
   */
  color?: ColorValue;
  /**
   * Fine-grained color overrides for individual picker elements.
   * When provided, these take precedence over the `color` prop.
   * Date picker color keys are used when `displayedComponents` is 'date' or 'dateAndTime'.
   * Time picker color keys are used when `displayedComponents` is 'hourAndMinute'.
   * Unset values fall back to Material 3 theme defaults.
   */
  elementColors?: DatePickerElementColors & TimePickerElementColors;
  /**
   * Determines what format the clock should be displayed in on Android.
   * Defaults to the device's 12-hour or 24-hour setting.
   */
  is24Hour?: boolean;
  /**
   * The language of the picker, as a BCP 47 language tag such as `'fr-FR'` or `'ar'`. It sets the
   * month and weekday names, the first day of the week, the digits, the headline date, the
   * Material 3 texts such as "Select date", and the layout direction. Defaults to the app's
   * language, which is the device's language unless the user picks one for the app in the system
   * settings. This prop has no effect when `displayedComponents` is `'hourAndMinute'`.
   */
  locale?: string;
  /**
   * Constrains which dates can be selected. Mirrors the native Compose `selectableDates` parameter.
   * `start` is the earliest selectable date, `end` is the latest.
   */
  selectableDates?: { start?: Date; end?: Date };
  /**
   * Modifiers for the component.
   */
  modifiers?: ModifierConfig[];
}

type NativeDatePickerProps = Omit<
  DateTimePickerProps,
  'variant' | 'onDateSelected' | 'initialDate' | 'elementColors' | 'selectableDates'
> & {
  variant?: AndroidVariant;
  initialDate?: number | null;
  selectableDates?: { start?: number | null; end?: number | null } | null;
  elementColors?: DatePickerElementColors & TimePickerElementColors;
} & ViewEvent<'onDateSelected', { date: number | null }>;

function convertSelectableDates(selectableDates?: {
  start?: Date;
  end?: Date;
}): { start?: number | null; end?: number | null } | null {
  if (!selectableDates) return null;
  return {
    start: selectableDates.start ? selectableDates.start.getTime() : null,
    end: selectableDates.end ? selectableDates.end.getTime() : null,
  };
}

function convertTimestampToDate(timestamp: number | null): Date | null {
  return timestamp == null ? null : new Date(timestamp);
}

function transformDateTimePickerProps(props: DateTimePickerProps): NativeDatePickerProps {
  const { modifiers, variant, initialDate, selectableDates, elementColors, color, ...rest } = props;

  // Convert ISO string to timestamp for Android
  const initialDateTimestamp = initialDate ? new Date(initialDate).getTime() : null;

  return {
    modifiers,
    ...(modifiers ? createViewModifierEventListener(modifiers) : undefined),
    ...rest,
    color,
    initialDate: initialDateTimestamp,
    selectableDates: convertSelectableDates(selectableDates),
    onDateSelected: ({ nativeEvent: { date } }) => {
      props.onDateSelected?.(convertTimestampToDate(date));
    },
    variant,
    ...(elementColors != null ? { elementColors } : undefined),
  };
}

const DatePickerNativeView: React.ComponentType<NativeDatePickerProps> = requireNativeView(
  'ExpoUI',
  'DateTimePickerView'
);

/**
 * Renders an inline `DateTimePicker` component.
 */
export function DateTimePicker(props: DateTimePickerProps) {
  return <DatePickerNativeView {...transformDateTimePickerProps(props)} />;
}

export interface DateRangePickerProps {
  /**
   * The initially selected start date, as an ISO 8601 string.
   */
  initialStartDate?: string | null;
  /**
   * The initially selected end date, as an ISO 8601 string. It must be on or after `initialStartDate`.
   */
  initialEndDate?: string | null;
  /**
   * Called once when the component mounts with the initial range, and again whenever the selected date range changes.
   * The end date is `null` while the user is selecting a range.
   */
  onDateRangeSelected?: (range: DateRangeSelection) => void;
  /**
   * The variant of the picker, which determines its appearance and behavior.
   * @default 'picker'
   */
  variant?: AndroidVariant;
  /**
   * Show a button to toggle between variants on Android.
   * @default true
   */
  showVariantToggle?: boolean;
  /**
   * Whether the picker shows its title, such as "Select date". When `false`, the picker passes
   * `null` to Material 3's `title` slot.
   * @default true
   */
  showTitle?: boolean;
  /**
   * Whether the picker shows its headline, which displays the current selection. When `false`,
   * the picker passes `null` to Material 3's `headline` slot.
   * @default true
   */
  showHeadline?: boolean;
  /**
   * The tint color to use on the picker elements.
   */
  color?: ColorValue;
  /**
   * Fine-grained color overrides for individual picker elements.
   */
  elementColors?: DatePickerElementColors;
  /**
   * The language of the picker, as a BCP 47 language tag such as `'fr-FR'` or `'ar'`. It sets the
   * month and weekday names, the first day of the week, the digits, the headline date, the
   * Material 3 texts such as "Select date", and the layout direction. Defaults to the app's
   * language, which is the device's language unless the user picks one for the app in the system
   * settings.
   */
  locale?: string;
  /**
   * Constrains which dates can be selected. `start` is the earliest selectable date and `end` is
   * the latest.
   */
  selectableDates?: { start?: Date; end?: Date };
  /**
   * Modifiers for the component.
   */
  modifiers?: ModifierConfig[];
}

type NativeDateRangePickerProps = Omit<
  DateRangePickerProps,
  'onDateRangeSelected' | 'initialStartDate' | 'initialEndDate' | 'selectableDates'
> & {
  initialStartDate?: number | null;
  initialEndDate?: number | null;
  selectableDates?: { start?: number | null; end?: number | null } | null;
} & ViewEvent<'onDateRangeSelected', { start: number | null; end: number | null }>;

function transformDateRangePickerProps(
  props: Omit<DateRangePickerProps, 'modifiers'>
): Omit<NativeDateRangePickerProps, 'modifiers'> {
  const {
    initialStartDate,
    initialEndDate,
    selectableDates,
    elementColors,
    onDateRangeSelected,
    ...rest
  } = props;
  return {
    ...rest,
    initialStartDate: initialStartDate ? new Date(initialStartDate).getTime() : null,
    initialEndDate: initialEndDate ? new Date(initialEndDate).getTime() : null,
    selectableDates: convertSelectableDates(selectableDates),
    onDateRangeSelected: ({ nativeEvent: { start, end } }) => {
      onDateRangeSelected?.({
        start: convertTimestampToDate(start),
        end: convertTimestampToDate(end),
      });
    },
    ...(elementColors != null ? { elementColors } : undefined),
  };
}

const DateRangePickerNativeView: React.ComponentType<NativeDateRangePickerProps> =
  requireNativeView('ExpoUI', 'DateRangePickerView');

/**
 * Renders an inline Material 3 date range picker.
 */
export function DateRangePicker(props: DateRangePickerProps) {
  const { modifiers, ...rest } = props;
  const nativeProps: NativeDateRangePickerProps = {
    modifiers,
    ...(modifiers ? createViewModifierEventListener(modifiers) : undefined),
    ...transformDateRangePickerProps(rest),
  };
  return <DateRangePickerNativeView {...nativeProps} />;
}

// -- Dialog views (used internally by the compat layer) ---------------------

export interface DatePickerDialogProps {
  /**
   * The initially selected date. When omitted, the dialog opens on the current month with no
   * selection and the confirm button stays disabled until a date is picked.
   */
  initialDate?: string | null;
  variant?: AndroidVariant;
  showVariantToggle?: boolean;
  /**
   * Whether the picker shows its title, such as "Select date". When `false`, the picker passes
   * `null` to Material 3's `title` slot.
   * @default true
   */
  showTitle?: boolean;
  /**
   * Whether the picker shows its headline, which displays the current selection. When `false`,
   * the picker passes `null` to Material 3's `headline` slot.
   * @default true
   */
  showHeadline?: boolean;
  confirmButtonLabel?: string;
  dismissButtonLabel?: string;
  color?: ColorValue;
  elementColors?: DatePickerElementColors & TimePickerElementColors;
  selectableDates?: { start?: Date; end?: Date };
  /**
   * The language of the dialog, as a BCP 47 language tag such as `'fr-FR'` or `'ar'`. It sets the
   * month and weekday names, the first day of the week, the digits, the headline date, the
   * Material 3 texts such as "Select date", the default button labels, and the layout direction.
   * Defaults to the app's language, which is the device's language unless the user picks one for
   * the app in the system settings.
   */
  locale?: string;
  onDateSelected?: (date: Date) => void;
  onDismissRequest: () => void;
}

type NativeDatePickerDialogProps = Omit<
  DatePickerDialogProps,
  | 'variant'
  | 'onDateSelected'
  | 'onDismissRequest'
  | 'initialDate'
  | 'elementColors'
  | 'selectableDates'
> & {
  variant?: AndroidVariant;
  initialDate?: number | null;
  selectableDates?: { start?: number | null; end?: number | null } | null;
  elementColors?: DatePickerElementColors & TimePickerElementColors;
} & ViewEvent<'onDateSelected', { date: Date }> &
  ViewEvent<'onDismissRequest', void>;

const DatePickerDialogNativeView: React.ComponentType<NativeDatePickerDialogProps> =
  requireNativeView('ExpoUI', 'DatePickerDialogView');

export function DatePickerDialog(props: DatePickerDialogProps) {
  const { variant, initialDate, selectableDates, elementColors, onDismissRequest, ...rest } = props;
  const nativeProps: NativeDatePickerDialogProps = {
    ...rest,
    variant,
    initialDate: initialDate ? new Date(initialDate).getTime() : null,
    selectableDates: convertSelectableDates(selectableDates),
    onDateSelected: ({ nativeEvent: { date } }) => {
      props.onDateSelected?.(new Date(date));
    },
    onDismissRequest,
    ...(elementColors != null ? { elementColors } : undefined),
  };
  return <DatePickerDialogNativeView {...nativeProps} />;
}

export interface DateRangePickerDialogProps extends Omit<DateRangePickerProps, 'modifiers'> {
  /**
   * The label for the button that confirms the selected range.
   * Defaults to the system "Ok" string, in the language set by `locale`.
   */
  confirmButtonLabel?: string;
  /**
   * The label for the button that dismisses the dialog.
   * Defaults to the system "Cancel" string, in the language set by `locale`.
   */
  dismissButtonLabel?: string;
  /** The tint color to use on the picker elements and dialog buttons. */
  color?: ColorValue;
  /** Callback function that is called when the user confirms a complete date range. */
  onDateRangeSelected?: (range: DateRangeSelection) => void;
  /** Callback function that is called when the dialog is dismissed. */
  onDismissRequest: () => void;
}

type NativeDateRangePickerDialogProps = Omit<NativeDateRangePickerProps, 'modifiers'> &
  Pick<DateRangePickerDialogProps, 'confirmButtonLabel' | 'dismissButtonLabel'> &
  ViewEvent<'onDismissRequest', void>;

const DateRangePickerDialogNativeView: React.ComponentType<NativeDateRangePickerDialogProps> =
  requireNativeView('ExpoUI', 'DateRangePickerDialogView');

/**
 * Renders a modal Material 3 date range picker.
 */
export function DateRangePickerDialog(props: DateRangePickerDialogProps) {
  const { confirmButtonLabel, dismissButtonLabel, onDismissRequest, ...rest } = props;
  const nativeProps: NativeDateRangePickerDialogProps = {
    ...transformDateRangePickerProps(rest),
    confirmButtonLabel,
    dismissButtonLabel,
    onDismissRequest,
  };
  return <DateRangePickerDialogNativeView {...nativeProps} />;
}

export interface TimePickerDialogProps {
  initialDate?: string | null;
  /**
   * The variant of the picker. `'picker'` shows the clock dial and `'input'` shows text fields for
   * the hour and the minute.
   * @default 'picker'
   */
  variant?: AndroidVariant;
  /**
   * Show a button next to the dialog buttons that switches between the clock dial and the text
   * fields. The dialog opens in `variant`. Unlike `DatePickerDialog`, the default is `false`, so
   * existing time dialogs do not change.
   * @default false
   */
  showVariantToggle?: boolean;
  is24Hour?: boolean;
  confirmButtonLabel?: string;
  dismissButtonLabel?: string;
  color?: ColorValue;
  elementColors?: DatePickerElementColors & TimePickerElementColors;
  onDateSelected?: (date: Date) => void;
  onDismissRequest: () => void;
}

type NativeTimePickerDialogProps = Omit<
  TimePickerDialogProps,
  'onDateSelected' | 'onDismissRequest' | 'initialDate' | 'elementColors'
> & {
  initialDate?: number | null;
  elementColors?: DatePickerElementColors & TimePickerElementColors;
} & ViewEvent<'onDateSelected', { date: Date }> &
  ViewEvent<'onDismissRequest', void>;

const TimePickerDialogNativeView: React.ComponentType<NativeTimePickerDialogProps> =
  requireNativeView('ExpoUI', 'TimePickerDialogView');

export function TimePickerDialog(props: TimePickerDialogProps) {
  const { initialDate, elementColors, onDismissRequest, ...rest } = props;
  const nativeProps: NativeTimePickerDialogProps = {
    ...rest,
    initialDate: initialDate ? new Date(initialDate).getTime() : null,
    onDateSelected: ({ nativeEvent: { date } }) => {
      props.onDateSelected?.(new Date(date));
    },
    onDismissRequest,
    ...(elementColors != null ? { elementColors } : undefined),
  };
  return <TimePickerDialogNativeView {...nativeProps} />;
}
