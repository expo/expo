---
"expo-file-system": patch
---

[iOS] Fixed a crash when uploading a file that doesn't exist with a background session. `File.upload()`, `UploadTask.uploadAsync()` and the legacy `createUploadTask()` now reject instead, also for a foreground session, which used to send an empty body.
