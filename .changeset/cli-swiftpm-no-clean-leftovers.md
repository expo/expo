---
'@expo/cli': patch
---

Remove the `[Expo] Configure project` build phase, the `Pods/` modules provider file, and its empty `ExpoModulesProviders` groups from the Xcode project when `expo prebuild --no-clean` sets up Swift Package Manager.
