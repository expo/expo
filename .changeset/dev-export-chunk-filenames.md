---
'@expo/metro-config': patch
---

Fix dev exports overwriting same-basename async chunks by hashing chunk contents when computing exported filenames.
