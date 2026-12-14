---
"expo-observe": patch
---

[Android] Keep the OkHttp client factory that the app set before `expo-observe` starts, so its client settings (for example certificate pinning) still apply to React Native requests.
