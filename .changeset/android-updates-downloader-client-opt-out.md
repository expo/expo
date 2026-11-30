---
'expo-updates': patch
'@expo/config-plugins': patch
'@expo/config-types': patch
---

[Android] Add the `updates.useReactNativeHttpClient` config option. It defaults to `true`, which keeps downloading updates with a client built from React Native's `OkHttpClientProvider`. Set it to `false` to download updates with a separate OkHttp client that does not inherit interceptors, certificate pinning, or other customizations installed through `OkHttpClientProvider.setOkHttpClientFactory`.
