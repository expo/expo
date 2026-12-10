---
'expo-modules-autolinking': patch
---

[iOS] `react-native-config` now reports the `platforms.ios.sourceDir` that a package's or the app's `react-native.config.js` sets. React Native's Swift Package Manager autolinking looks for the package's `Package.swift` there. A folder outside the package or a value that is not a string is ignored with a warning.
