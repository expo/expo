---
"expo-file-system": patch
---

`File.create()` and `Directory.createFile()` now throw `ERR_UNABLE_TO_CREATE` when the parent directory does not exist. On iOS it created nothing and threw nothing, and on Android it threw `ERR_UNEXPECTED`.
