---
'expo-observe': patch
---

[Android] Report a crash of a process that did not store a session under a new session for that process, as on iOS. Before, the crash was stored without a session and was not sent. When consent comes from the app config, crashes from before the first launch with consent are not reported.
