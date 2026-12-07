---
'expo-modules-cli': patch
---

`typegen` now generates types for `@ExpoView` views and for the package. Each view gets `<Name>Props`, with the props and events of its `@ViewProps` struct, `<Name>Ref`, with the `@JS` functions and properties that JavaScript calls on the ref of the view, and `<Name>`, the type of its component. `NativePackage` is the type of the object that `requireNative` returns for the package, with its public modules, shared object classes, and views.
