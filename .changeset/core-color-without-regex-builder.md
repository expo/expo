---
'expo-modules-core': patch
---

[iOS] Parse CSS color functions without `RegexBuilder`. In modules that import `ExpoModulesCore`, `String.starts(with:)` no longer compiles a regular expression on each call.
