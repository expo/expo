---
'@expo/ui': patch
---

Add Jest mocks of the `ExpoUI` module, its `ObservableState` and `WorkletCallback` classes, and the views of the package, generated from the Swift sources with `expo-modules mockgen`. jest-expo loads them from `mocks/native`. On iOS, the state of `useNativeState` now keeps the value that JavaScript sets, also after `jest.resetAllMocks()`. In the mocks, `withAnimation` returns a promise, like on native. On Android, `<Host>` now renders in Jest: the mock of `getMaterialColors` returns a palette with no colors.
