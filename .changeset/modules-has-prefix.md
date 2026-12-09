---
'expo-dev-launcher': patch
'expo-image-picker': patch
'expo-network': patch
'expo-router': patch
'expo-sharing': patch
'expo-video': patch
---

[iOS] Check string prefixes with `hasPrefix(_:)`, which does not compile a regular expression when `RegexBuilder` is loaded.
