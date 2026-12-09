---
'expo-observe': patch
---

Fix an unhandled promise rejection on Android, "Cannot return shared object: its JavaScript instance is no longer available", thrown by `getMainSession()` in the navigation integrations. The integrations now keep a reference to the main session, so its JavaScript object is not garbage collected between navigations. If the session still can't be read, the navigation metric is dropped instead of rejecting.
