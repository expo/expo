---
'expo-observe': patch
---

[Android] Attribute native crashes to a session of the process that died. A crash of a process that did not store a session is now reported under a new session for that process, as on iOS. Before, it was reported on an older session of a different process. The new session leaves build and update fields empty because Android did not capture them at crash time. When consent comes from the app config, crashes from before the first launch with consent are not reported.
