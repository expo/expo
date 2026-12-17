---
'expo-modules-core': patch
'expo-insights': patch
'expo-observe': patch
'expo-task-manager': patch
---

[iOS] Read one constant of the app context without computing all of the constants. The embedded app config is now read and parsed only once. `expo-insights`, `expo-observe` and `expo-task-manager` no longer compute the list of system fonts and the other constants that they don't use.
