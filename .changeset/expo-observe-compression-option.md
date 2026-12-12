---
'expo-observe': patch
---

Add the `extra.eas.observe.compression` app config option. Set it to `"none"` to send uncompressed JSON to a custom endpoint that cannot read gzip. The default is `"gzip"`, and uploads to a custom endpoint are also gzip-compressed.
