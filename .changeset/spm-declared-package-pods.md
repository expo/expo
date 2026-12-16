---
'expo': patch
---

[iOS] The Swift Package Manager integration no longer warns that a module's CocoaPods dependency has no SwiftPM counterpart when the module's `Package.swift` declares a package with that name, such as `ReachabilitySwift` for `expo-updates`.
