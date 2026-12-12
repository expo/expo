---
'expo-localization': major
---

Replace `getCalendars()`, `useCalendars()` and the device settings in `Locale` with one function and one hook for each setting: `getCalendar()`, `getCurrencies()`, `getFirstWeekday()`, `getMeasurementSystem()`, `getNumberFormat()`, `getTemperatureUnit()`, `getTimeZone()`, `getUses24hourClock()`, and the matching `use*` hooks. Remove the `Calendar` type and the `currencyCode`, `currencySymbol`, `languageCurrencyCode`, `languageCurrencySymbol`, `decimalSeparator`, `digitGroupingSeparator`, `measurementSystem` and `temperatureUnit` fields from `Locale`.
