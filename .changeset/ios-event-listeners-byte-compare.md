---
'expo-modules-core': patch
---

[iOS] Compare the byte counts of event names first, and then their bytes with `memcmp`, when finding the listeners of an emitted event.
