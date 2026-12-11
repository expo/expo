---
'expo-modules-core': patch
---

[iOS] Fix event listeners in the main runtime that stayed in memory after a shared object was released in another runtime (for example, the worklets UI runtime), or after a frozen shared object (for example, a view prop in development) was released.
