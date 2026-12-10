import { useEffect, useReducer } from 'react';

import ExpoLocalization, { addSettingsListener } from './ExpoLocalization';
import type {
  CalendarIdentifier,
  Currency,
  MeasurementSystem,
  NumberFormat,
  TemperatureUnit,
  Weekday,
} from './Localization.types';

export * from './Localization.types';

/**
 * List of user's locales, returned as an array of objects of type `Locale`.
 * Guaranteed to contain at least 1 element.
 * These are returned in the order the user defines in their device settings.
 * @example
 * ```js
 * [{
 *   "languageTag": "pl-PL",
 *   "languageCode": "pl",
 *   "scriptCode": "Latn",
 *   "regionCode": "PL",
 *   "textDirection": "ltr"
 * }]
 * ```
 */
export const getLocales = ExpoLocalization.getLocales;

/**
 * List of the user's currencies, returned as an array of objects of type `Currency`.
 * The device region currency comes first. Then comes the currency of each locale in `getLocales()`, without duplicates.
 * The list is empty if no currency is found. It is always empty on Web.
 * @example
 * ```js
 * [{ "code": "PLN", "symbol": "zł" }, { "code": "EUR", "symbol": "€" }]
 * ```
 */
export const getCurrencies: () => Currency[] = ExpoLocalization.getCurrencies;

/**
 * The calendar identifier, one of [Unicode calendar types](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Locale/calendar).
 * On iOS, it comes from the Calendar setting under Language & Region. The [calendar identifiers](https://developer.apple.com/documentation/foundation/calendar/identifier) are mapped to the corresponding Unicode types. It never returns `'dangi'` or `'islamic-rgsa'`, because iOS does not implement them.
 * On Android, it comes from the first system locale. It is limited to one of the device's [available calendar types](https://developer.android.com/reference/java/util/Calendar#getAvailableCalendarTypes()). On Android 7, it is always `'gregory'`.
 * On Web, it can be `null`.
 * @example
 * `'gregory'`, `'buddhist'`, `'japanese'`.
 */
export const getCalendar: () => CalendarIdentifier | null = ExpoLocalization.getCalendar;

/**
 * The first day of the week. For most calendars Sunday is numbered `1`, with Saturday being number `7`.
 * On iOS, it comes from the First Day of Week setting under Language & Region.
 * On Android, it comes from the first system locale: the First day of week regional preference (the `fw` locale keyword) first, then the region of that locale.
 * Can be `null` on some browsers that don't support the [weekInfo](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Locale/weekInfo) property in [Intl](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl) API.
 * @example
 * `1`, `7`.
 */
export const getFirstWeekday: () => Weekday | null = ExpoLocalization.getFirstWeekday;

/**
 * The measurement system of the device.
 * On iOS, it comes from the Measurement System setting under Language & Region.
 * On Android, it comes from the first system locale: the Measurement system regional preference (the `ms` locale keyword) first, then the region of that locale. On MIUI, it does not use the MIUI region setting.
 * Is `null` on Web, as user chosen measurement system is not exposed on the web and using locale to determine measurement systems is unreliable.
 * @example
 * `'metric'`, `'us'`, `'uk'`.
 */
export const getMeasurementSystem: () => MeasurementSystem | null =
  ExpoLocalization.getMeasurementSystem;

/**
 * The separators used to format numbers.
 * On iOS, they come from the Number Format setting under Language & Region.
 * On Android, they come from the first system locale.
 * On Web, they come from the first navigator locale.
 * @example
 * ```js
 * {
 *   "decimalSeparator": ",",
 *   "groupingSeparator": " "
 * }
 * ```
 */
export const getNumberFormat: () => NumberFormat = ExpoLocalization.getNumberFormat;

/**
 * The region code for the device. It comes from the Region setting under Language & Region on iOS.
 * On Android, it is the region of the first system locale. The Region setting on Android 16 changes this region. The per-app language does not change it. On MIUI, it comes from the MIUI region setting.
 * On Web, it is parsed from the first locale and can be `null`.
 * @example
 * `'US'`, `'PL'`.
 */
export const getRegion: () => string | null = ExpoLocalization.getRegion;

/**
 * The temperature unit of the device.
 * On iOS, it comes from the Temperature setting under Language & Region.
 * On Android, it comes from the first system locale: the Temperature regional preference (the `mu` locale keyword) first, then the region of that locale. On MIUI, it does not use the MIUI region setting.
 * On Web, it comes from the region of the first navigator locale.
 * On Android and Web, returns `null` if the region is unknown.
 * @example
 * `'celsius'`, `'fahrenheit'`.
 */
export const getTemperatureUnit: () => TemperatureUnit | null = ExpoLocalization.getTemperatureUnit;

/**
 * The time zone of the device. Can be `null` on Web.
 * @example
 * `'America/Los_Angeles'`, `'Europe/Warsaw'`, `'GMT+1'`.
 */
export const getTimeZone: () => string | null = ExpoLocalization.getTimeZone;

/**
 * `true` when the device settings use the 24-hour time format.
 * On iOS, it comes from the 24-Hour Time setting under General > Date & Time.
 * On Android, it comes from the Use 24-hour format system setting. It is `null` when the React context is not available.
 * On Web, it comes from the first navigator locale. It is `null` on browsers where [`Intl.DateTimeFormat.prototype.resolvedOptions()`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/resolvedOptions) returns neither `hourCycle` nor `hour12`.
 */
export const getUses24hourClock: () => boolean | null = ExpoLocalization.getUses24hourClock;

/**
 * Returns the result of `getter`, and calls `getter` again each time the OS localization settings change.
 */
function useSettingsValue<T>(getter: () => T) {
  const [value, update] = useReducer(
    () => getter(),
    undefined,
    () => getter()
  );
  useEffect(() => {
    const subscription = addSettingsListener(update);
    return subscription.remove;
  }, []);
  return value;
}

/**
 * A hook providing a list of user's locales, returned as an array of objects of type `Locale`.
 * Guaranteed to contain at least 1 element.
 * These are returned in the order the user defines in their device settings.
 * If the OS settings change, the hook will rerender with a new list of locales.
 * @example
 * ```js
 * [{
 *   "languageTag": "pl-PL",
 *   "languageCode": "pl",
 *   "scriptCode": "Latn",
 *   "regionCode": "PL",
 *   "textDirection": "ltr"
 * }]
 * ```
 */
export function useLocales() {
  return useSettingsValue(getLocales);
}

/**
 * A hook providing the list of the user's currencies. See `getCurrencies()`.
 * If the OS settings change, the hook will rerender with the new list.
 * @example
 * ```js
 * [{ "code": "PLN", "symbol": "zł" }, { "code": "EUR", "symbol": "€" }]
 * ```
 */
export function useCurrencies() {
  return useSettingsValue(getCurrencies);
}

/**
 * A hook providing the calendar identifier. See `getCalendar()`.
 * If the OS settings change, the hook will rerender with the new calendar identifier.
 * @example
 * `'gregory'`, `'buddhist'`, `'japanese'`.
 */
export function useCalendar() {
  return useSettingsValue(getCalendar);
}

/**
 * A hook providing the first day of the week. See `getFirstWeekday()`.
 * If the OS settings change, the hook will rerender with the new value.
 * @example
 * `1`, `7`.
 */
export function useFirstWeekday() {
  return useSettingsValue(getFirstWeekday);
}

/**
 * A hook providing the measurement system of the device. See `getMeasurementSystem()`.
 * If the OS settings change, the hook will rerender with the new measurement system.
 * @example
 * `'metric'`, `'us'`, `'uk'`.
 */
export function useMeasurementSystem() {
  return useSettingsValue(getMeasurementSystem);
}

/**
 * A hook providing the separators used to format numbers. See `getNumberFormat()`.
 * If the OS settings change, the hook will rerender with the new separators.
 * @example
 * ```js
 * {
 *   "decimalSeparator": ",",
 *   "groupingSeparator": " "
 * }
 * ```
 */
export function useNumberFormat() {
  return useSettingsValue(getNumberFormat);
}

/**
 * A hook providing the region code for the device. See `getRegion()`.
 * If the OS settings change, the hook will rerender with the new region code.
 * @example
 * `'US'`, `'PL'`.
 */
export function useRegion() {
  return useSettingsValue(getRegion);
}

/**
 * A hook providing the temperature unit of the device. See `getTemperatureUnit()`.
 * If the OS settings change, the hook will rerender with the new temperature unit.
 * @example
 * `'celsius'`, `'fahrenheit'`.
 */
export function useTemperatureUnit() {
  return useSettingsValue(getTemperatureUnit);
}

/**
 * A hook providing the time zone of the device. See `getTimeZone()`.
 * If the time zone changes, the hook will rerender with the new time zone.
 * On Web, browsers do not report time zone changes, so the hook only rerenders when the browser language changes.
 * @example
 * `'America/Los_Angeles'`, `'Europe/Warsaw'`, `'GMT+1'`.
 */
export function useTimeZone() {
  return useSettingsValue(getTimeZone);
}

/**
 * A hook providing `true` when the device settings use the 24-hour time format. See `getUses24hourClock()`.
 * If the OS settings change, the hook will rerender with the new value.
 */
export function useUses24hourClock() {
  return useSettingsValue(getUses24hourClock);
}
