---
'expo-modules-core': minor
---

[iOS] Events of modules and shared objects are faster: `emit` and `@Event` no longer read a weak reference to the module holder or the app context for each event.
