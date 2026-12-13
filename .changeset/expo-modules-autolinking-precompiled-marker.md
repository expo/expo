---
'expo-modules-autolinking': patch
---

[iOS] Keep the `.last_build_configuration` marker of precompiled modules when CocoaPods cleans a pod, so a Debug build after a Release build and a `pod install` that adds a pod no longer links the Release xcframework and crashes at launch.
