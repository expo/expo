---
'expo': patch
---

Fix SwiftPM builds under pnpm failing in the app config and update resources script phases, which now find `expo-constants` and `expo-updates` through `expo` when the app does not depend on them directly.
