---
'expo-dev-launcher': patch
---

[iOS] Fix release builds that embed an app extension keeping `NSLocalNetworkUsageDescription` and `_expo._tcp` in `Info.plist`. The config plugin now puts the strip build phase after the phase that copies the app extension, whatever the name of that phase and the order of the config plugins that change the Xcode project, such as `expo-widgets` and `expo-sharing`.
