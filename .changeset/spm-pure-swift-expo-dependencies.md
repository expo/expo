---
'expo': patch
---

[iOS] The Expo SwiftPM plugin builds a Swift-only module that imports another Expo module built from source, such as `expo-widgets` with `@expo/ui`. When the plugin cannot link such a dependency, it refuses the module and reports why.
