---
'expo-image': patch
---

[iOS] Fix loading many `ph://` images at once blocking the shared thread pool, which could hang the app. Photos are now looked up one at a time, and a cancelled load no longer looks its photo up.
