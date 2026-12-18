---
"expo-calendar": patch
---

Preserve `CalendarEvent.id` on Android after calling `event.delete()` so subsequent `CalendarEvent.get(event.id)` calls reject with `ERR_EVENT_NOT_FOUND` instead of `ERR_UNEXPECTED`.
