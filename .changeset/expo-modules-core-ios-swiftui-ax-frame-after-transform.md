---
'expo-modules-core': patch
---

[iOS] Fix stale accessibility frames of SwiftUI views after an ancestor moves with a `transform`, which made XCTest, Appium and Maestro taps miss the view.
