---
'@expo/cli': patch
---

Under Swift Package Manager, `expo prebuild` adds the app target's package dependencies to framework targets that set `EXPO_SPM_INHERIT_APP_WIRING = YES`, and bases them on the `ReactNativeSPM.xcconfig` that React Native generates. It also copies the app target's expo-constants and expo-updates resource phases, so those modules find their resource bundles inside the framework.
