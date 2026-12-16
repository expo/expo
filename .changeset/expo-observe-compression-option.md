---
'expo-observe': patch
---

Add the `extra.eas.observe.compression` app config option. Set it to `"gzip"` to compress uploads to a custom endpoint. Uploads to a custom endpoint are not compressed by default. Uploads to the Expo Observe endpoint are gzip-compressed by default.
