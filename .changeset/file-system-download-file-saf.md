---
"expo-file-system": patch
---

[Android] `File.downloadFileAsync` can download into a file or a directory from the Storage Access Framework. A failed download no longer leaves a partial file that it created.
