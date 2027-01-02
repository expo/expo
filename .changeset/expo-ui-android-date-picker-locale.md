---
'@expo/ui': patch
---

[Android] Add a `locale` prop to `DateTimePicker`, `DatePickerDialog`, `DateRangePicker` and `DateRangePickerDialog`. It takes a BCP 47 language tag and shows the picker in that language instead of the app's: month and weekday names, the first day of the week, digits, the headline date, the Material 3 texts and the layout direction. The community `DateTimePicker` now passes its `locale` prop on Android too.
