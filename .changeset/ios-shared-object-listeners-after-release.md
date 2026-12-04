---
'expo-modules-core': patch
---

[iOS] Fix event listeners of a released shared object that stayed in memory until the app context was destroyed, when another runtime (for example, the worklets UI runtime) used the object.
