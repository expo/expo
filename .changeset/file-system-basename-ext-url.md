---
"expo-file-system": patch
---

`Paths.basename()` now removes the `ext` suffix from URIs such as `file:///data/c.tar.gz`, the same way it does for plain paths.
