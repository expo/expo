---
"expo-widgets": patch
---

[iOS] Add `addActivitiesEnabledListener()`, which is called when the user allows or disallows Live Activities for the app. An app can now update its state when the setting changes while it runs, instead of reading `areActivitiesEnabled()` again.
