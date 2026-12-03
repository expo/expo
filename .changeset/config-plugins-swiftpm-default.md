---
'@expo/config-plugins': major
---

`IOSConfig.SwiftPackageManager.isSwiftPMEnabled` now returns `true` unless the app config sets `"ios": { "useCocoaPods": true }`. It no longer reads `experiments.swiftPackageManager`.
