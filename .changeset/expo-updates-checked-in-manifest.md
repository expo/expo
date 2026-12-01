---
'expo-updates': patch
'expo': patch
---

[iOS] Add a checked-in Package.swift so that the Expo SwiftPM plugin builds expo-updates directly from it. Under SwiftPM, the build switches come from `ExpoUpdatesSettings`, the resources phase writes `EXUpdates.bundle` into the app, and `"expo.updates.createUpdatesResources": "false"` in `Podfile.properties.json` turns that phase off.
