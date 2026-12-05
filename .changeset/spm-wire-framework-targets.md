---
'@expo/cli': patch
---

Under Swift Package Manager, `expo prebuild` adds the app target's package dependencies to framework targets that set `EXPO_SPM_INHERIT_APP_WIRING = YES`.
