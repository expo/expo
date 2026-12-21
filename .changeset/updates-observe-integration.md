---
'expo-updates': patch
---

Add the Expo Observe integration of `expo-updates`, which reports the errors that `expo-updates` logs, and its warnings when `reportWarnings` is set. The `ignoredCodes` and `ignoredKeys` options skip log entries. `expo-observe` runs it when `Observe.configure` enables `integrations['expo-updates']`, starting at launch with the config of the last `configure` call.
