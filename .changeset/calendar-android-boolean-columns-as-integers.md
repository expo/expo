---
'expo-calendar': patch
---

Fix all-day events being laid out as timed events on Android. Boolean columns such as `allDay` are now written to the calendar provider as `0` or `1` instead of a `Boolean`, which the provider cannot read as an integer. The dates of an all-day event are stored at midnight UTC of their calendar date in the event's time zone (the device time zone when omitted), and the duration of a recurring event without an end is written in the `P<seconds>S` form the provider expects.
