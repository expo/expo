---
'expo-network': patch
---

On Android, the `ConnectivityManager` reads behind each network state event (`getActiveNetwork`, `getNetworkCapabilities`, `getLinkProperties`) run on a background `HandlerThread` instead of the main looper. Only `sendEvent` is posted to the main thread. These binder calls could stall the main thread for hundreds of milliseconds on a busy system server.
