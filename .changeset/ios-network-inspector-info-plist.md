---
'expo-build-properties': patch
'expo-dev-launcher': major
---

[iOS] Breaking change: the `EX_DEV_CLIENT_NETWORK_INSPECTOR` environment variable and Podfile property no longer turn off the Network Inspector of `expo-dev-launcher`. Every Debug build now compiles the inspector, and the `EXDevClientNetworkInspector` key in **Info.plist** turns it off at runtime. If your app sets `EX_DEV_CLIENT_NETWORK_INSPECTOR` to `false` and does not use `expo-build-properties`, add `EXDevClientNetworkInspector` to **Info.plist** as a Boolean set to `NO`. Otherwise, the inspector is on again in Debug builds. `pod install` prints a warning when the property is `false` and no app **Info.plist** sets the key.

`expo-build-properties` sets that key to `false` when `ios.networkInspector` is `false`, removes it when the option is `true`, and leaves it unchanged when the option is not set.
