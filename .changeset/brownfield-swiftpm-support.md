---
'expo-brownfield': patch
---

Support Swift Package Manager in `npx expo prebuild`. Prebuild marks the framework target with `EXPO_SPM_INHERIT_APP_WIRING` and does not edit `ios/Podfile`. `expo-brownfield build:ios` still needs CocoaPods.
