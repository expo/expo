---
'expo-observe': patch
---

[Android] Attribute native crashes to a session of the process that died. A death of a process that did not store a session is now reported without a session, not on an older session of a different process.
