---
'expo': minor
'expo-media-session': minor
---

[iOS] A module built from its checked-in Package.swift can depend on the `ExpoMediaSessionHeaders` package, which the SwiftPM plugin emits over the new `ExpoMediaSessionHeaders.xcframework` of `expo-media-session`. `expo-media-session` publishes its precompiled XCFrameworks, including the headers XCFramework, in the npm package.
