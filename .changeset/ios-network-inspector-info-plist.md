---
'expo-build-properties': patch
'expo-dev-launcher': patch
---

[iOS] Compile the Network Inspector into every Debug build of `expo-dev-launcher`. The `EXDevClientNetworkInspector` key in **Info.plist** turns it off at runtime. `expo-build-properties` sets that key to `false` when `ios.networkInspector` is `false`, removes it when the option is `true`, and leaves it unchanged when the option is not set. The `EX_DEV_CLIENT_NETWORK_INSPECTOR` environment variable and Podfile property no longer change the iOS build. An app that does not use `expo-build-properties` sets `EXDevClientNetworkInspector` to `false` in **Info.plist** to turn the inspector off.
