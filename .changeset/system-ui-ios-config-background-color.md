---
'expo-system-ui': patch
---

Fix iOS keeping the first `backgroundColor` from the app config after a new build changes it. The config color is no longer saved to `UserDefaults`; only a color set with `setBackgroundColorAsync` is.
