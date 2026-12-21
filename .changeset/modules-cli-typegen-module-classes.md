---
'expo-modules-cli': patch
'@expo/ui': patch
---

`expo-modules typegen` declares the classes of `@ExpoModule(classes:)` as members of the module, like native. The generated type of the `ExpoUI` module now has its `ObservableState` and `WorkletCallback` classes.
