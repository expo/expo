---
"expo-file-system": patch
---

`File.create()` and `Directory.createFile()` now throw `ERR_UNABLE_TO_CREATE` when the parent directory does not exist. On iOS it created nothing and threw nothing, and on Android it threw `ERR_UNEXPECTED`. On Android, `Directory.createDirectory()` now also throws `ERR_UNABLE_TO_CREATE` in this case, instead of returning a directory that does not exist.
