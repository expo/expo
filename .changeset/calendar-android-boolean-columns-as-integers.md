---
'expo-calendar': patch
---

Fix all-day events being laid out as timed events on Android. Boolean columns such as `allDay` are now written to the calendar provider as `0` or `1` instead of a `Boolean`, which the provider cannot read as an integer.
