---
'expo-modules-autolinking': minor
---

[iOS] Add the `apple.reactNativeSourceDir` option to `expo-module.config.json`. `react-native-config` reports it as the iOS `sourceDir`, where React Native's Swift Package Manager autolinking looks for the package's `Package.swift`. A folder outside the package is ignored with a warning.
