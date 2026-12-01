---
'expo-build-properties': patch
'expo-dev-launcher': patch
---

[iOS] Turn off the Network Inspector of a prebuilt `expo-dev-launcher` when `ios.networkInspector` is `false`. `expo-build-properties` now also sets `EXDevClientNetworkInspector` to `false` in **Info.plist**, and `expo-dev-launcher` reads that key at runtime.
