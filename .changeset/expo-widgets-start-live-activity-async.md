---
'expo-widgets': minor
---

[iOS] Add `LiveActivityFactory.startAsync()`, which starts a Live Activity without blocking the JavaScript thread. `start()` is synchronous and waits for `Activity.request` to return, which holds the JS thread while the system creates the activity (about 50 ms on an iOS 26 Simulator), so an activity started on a button press drops frames. The factory's instance map is now guarded by a lock, since `startAsync()` adds to it off the JS thread.
