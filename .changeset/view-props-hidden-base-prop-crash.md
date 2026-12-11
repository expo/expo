---
'expo-modules-core': patch
---

[iOS] Fix a crash in a view of Expo Modules API 2.0 whose `@ViewProps(extending:)` struct declares a prop with the same name as a base prop, when React changes a base prop declared after the hidden one.
