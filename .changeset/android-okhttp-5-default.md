---
"expo": patch
"expo-build-properties": patch
---

[Android] Apps now use OkHttp 5 by default. The `expo` package adds `com.squareup.okhttp3:okhttp` and `com.squareup.okhttp3:okhttp-urlconnection` 5.5.1, and Gradle uses that version in place of the OkHttp 4 version that React Native depends on. OkHttp 5 enables fast fallback (Happy Eyeballs) by default.

A library that does not work with OkHttp 5 can fail to build or fail at runtime. To stay on OkHttp 4, set `android.useOkHttp5` to `false` in the `expo-build-properties` config plugin, or add `expo.useOkHttp5=false` to **android/gradle.properties**.
