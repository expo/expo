---
'@expo/config-plugins': patch
---

`IOSConfig.SwiftPackageManager.isSwiftPMEnabled` now returns `true` unless the app config sets `"ios": { "useCocoaPods": true }`. It no longer reads `experiments.swiftPackageManager`.
