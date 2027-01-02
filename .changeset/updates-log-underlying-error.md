---
"expo-updates": patch
---

Name the underlying error in the `values` of a log entry from `readLogEntriesAsync`. On iOS, an entry logged for a system error has `errorDomain` and `errorCode`, such as `NSURLErrorDomain` and `-1200`. On Android, an entry logged for an exception has `errorClass`, the class of its root cause.
