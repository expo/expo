---
'expo-modules-cli': patch
'@expo/ui': patch
---

`expo-modules typegen` declares the classes of `@ExpoModule(classes:)` as members of the module, like native. The generated type of the `ExpoUI` module now has its `ObservableState` and `WorkletCallback` classes. `typegen` and `mockgen` show a warning for a class in `classes:` that the scan didn't find, for example a class outside the scanned directories, because the module then has no member for it.
