---
'expo-modules-core': patch
---

[iOS] Fix a use-after-free crash when releasing a dropped module's JavaScript object while its `AppContext` is being deallocated.
