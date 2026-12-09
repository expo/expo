import { useEffect, useReducer } from 'react';

import ExpoLocalization, { addSettingsListener } from './ExpoLocalization';

export * from './Localization.types';

/**
 * List of user's locales, returned as an array of objects of type `Locale`.
 * Guaranteed to contain at least 1 element.
 * These are returned in the order the user defines in their device settings.
 * On the web currency and measurements systems are not provided, instead returned as null.
 * If needed, you can infer them from the current region using a lookup table.
 * @example
 * ```js
 * [{
 *   "languageTag": "pl-PL",
 *   "languageCode": "pl",
 *   "textDirection": "ltr",
 *   "digitGroupingSeparator": " ",
 *   "decimalSeparator": ",",
 *   "measurementSystem": "metric",
 *   "currencyCode": "PLN",
 *   "currencySymbol": "zł",
 *   "temperatureUnit": "celsius"
 * }]
 * ```
 */
export const getLocales = ExpoLocalization.getLocales;

/**
 * The region code for the device. It comes from the Region setting under Language & Region on iOS.
 * On Android, it is the region of the first system locale. The Region setting on Android 16 changes this region. The per-app language does not change it. On MIUI, it comes from the MIUI region setting.
 * On Web, it is parsed from the first locale and can be `null`.
 * @example
 * `'US'`, `'PL'`.
 */
export const getRegion: () => string | null = ExpoLocalization.getRegion;

/**
 * List of user's preferred calendars, returned as an array of objects of type `Calendar`.
 * Guaranteed to contain at least 1 element.
 * For now always returns a single element, but it's likely to return a user preference list on some platforms in the future.
 * @example
 * ```js
 * [{
 *   "calendar": "gregory",
 *   "timeZone": "Europe/Warsaw",
 *   "uses24hourClock": true,
 *   "firstWeekday": 1
 * }]
 * ```
 */
export const getCalendars = ExpoLocalization.getCalendars;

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
 * On the web currency and measurements systems are not provided, instead returned as null.
 * If needed, you can infer them from the current region using a lookup table.
 * If the OS settings change, the hook will rerender with a new list of locales.
 * @example
 * ```js
 * [{
 *   "languageTag": "pl-PL",
 *   "languageCode": "pl",
 *   "textDirection": "ltr",
 *   "digitGroupingSeparator": " ",
 *   "decimalSeparator": ",",
 *   "measurementSystem": "metric",
 *   "currencyCode": "PLN",
 *   "currencySymbol": "zł",
 *   "temperatureUnit": "celsius"
 * }]
 * ```
 */
export function useLocales() {
  return useSettingsValue(getLocales);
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
 * A hook providing a list of user's preferred calendars, returned as an array of objects of type `Calendar`.
 * Guaranteed to contain at least 1 element.
 * For now always returns a single element, but it's likely to return a user preference list on some platforms in the future.
 * If the OS settings change, the hook will rerender with a new list of calendars.
 * @example
 * ```js
 * [{
 *   "calendar": "gregory",
 *   "timeZone": "Europe/Warsaw",
 *   "uses24hourClock": true,
 *   "firstWeekday": 1
 * }]
 * ```
 */
export function useCalendars() {
  return useSettingsValue(getCalendars);
}
