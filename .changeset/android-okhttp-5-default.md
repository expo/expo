---
"expo-template-bare-minimum": patch
"expo-build-properties": patch
---

[Android] Apps now use OkHttp 5 by default. **android/app/build.gradle** adds `com.squareup.okhttp3:okhttp` and `com.squareup.okhttp3:okhttp-urlconnection` 5.5.1 when `expo.useOkHttp5` is `true` in **android/gradle.properties**, and Gradle uses that version in place of the OkHttp 4 version that React Native depends on. OkHttp 5 enables fast fallback (Happy Eyeballs) by default.

A library that does not work with OkHttp 5 can fail to build or fail at runtime. To stay on OkHttp 4, set `android.useOkHttp5` to `false` in the `expo-build-properties` config plugin, or set `expo.useOkHttp5=false` in **android/gradle.properties**.
