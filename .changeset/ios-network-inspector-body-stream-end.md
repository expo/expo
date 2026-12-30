---
'expo-modules-core': patch
---

[iOS] Fixed the network inspector looping forever at 100% CPU, and hanging every later request, when a request body stream keeps reporting bytes after its end.
