---
'@expo/ui': patch
---

Add Jest mocks of the `ExpoUI` module, its `ObservableState` and `WorkletCallback` classes, and the views of the package, generated from the Swift sources with `expo-modules mockgen`. jest-expo loads them from `mocks/native`. In the mocks, `withAnimation` returns a promise, like on native.
