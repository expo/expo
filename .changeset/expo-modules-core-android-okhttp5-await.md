---
'expo-modules-core': patch
---

[Android] Fixed `Call.await()` crashing with `NoClassDefFoundError: okhttp3.internal.Util` when the app uses OkHttp 5 and the coroutine is cancelled before the response arrives.
