---
'expo-modules-core': patch
---

[iOS] Parse CSS color functions faster. In modules that import `ExpoModulesCore`, `String.starts(with:)` no longer compiles a regular expression on each call. `ExpoModulesCore` no longer imports `RegexBuilder`, so a module that uses `RegexBuilder` APIs must import `RegexBuilder` itself.
