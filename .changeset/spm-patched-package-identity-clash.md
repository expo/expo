---
'expo': patch
---

[iOS] The Expo SwiftPM plugin now fails the sync when a package that an Expo module patches has the same identity as a package in `ios.swiftPackages`, a package that React Native declares, or a package that the Expo modules use.
