---
'@expo/ui': patch
---

[Android] Add a `locale` prop to `DateTimePicker`, `DatePickerDialog`, `DateRangePicker` and `DateRangePickerDialog`. It takes a BCP 47 language tag and shows the picker in that language instead of the device's: month and weekday names, digits, the headline date, the Material 3 texts and the layout direction. The community `DateTimePicker` now passes its `locale` prop on Android too.
