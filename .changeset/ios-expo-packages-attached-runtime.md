---
'expo-modules-core': patch
---

[iOS] Fixed `expo.packages` in the worklets UI runtime returning module objects and classes of the React Native runtime. A module that a worklet reads from `expo.packages` now belongs to the UI runtime. Shared object classes and views of a package are `undefined` there.
