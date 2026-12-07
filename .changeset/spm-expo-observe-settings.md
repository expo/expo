---
'expo': patch
---

[iOS] Generate the `ExpoObserveSettings` package, with a C header for Objective-C sources, for a checked-in Package.swift in the SwiftPM plugin. The package takes `EAS_BUILD_ID` when the SwiftPM packages sync. A local rebuild that does not sync them again keeps the old ID, the same as a CocoaPods build without `pod install`. EAS builds run fresh, so each one has its own ID.
