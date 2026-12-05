---
'expo-modules-core': patch
---

[iOS] Fix event listeners of a released shared object that stayed in memory when another runtime (for example, the worklets UI runtime) used the object, or when its JS object was frozen (for example, a view prop in development).
