---
'expo-file-system': patch
---

Make `File` and `Directory` construction and the `name`, `extension`, and `parentDirectory` getters faster for plain `file://` URIs. They no longer parse these URIs with `URL`, which is slow in Hermes.
