---
"expo-calendar": patch
---

[Android] Preserve `id` after `delete()` on `Calendar`, `CalendarEvent`, and `CalendarAttendee` instances. `CalendarEvent.get(event.id)` now rejects with `ERR_EVENT_NOT_FOUND` instead of `ERR_UNEXPECTED` after the event is deleted.
