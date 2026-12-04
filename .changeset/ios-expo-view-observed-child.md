---
'expo-modules-core': minor
---

[iOS] Move `NativeChild` to the top level of `ExpoModulesCore` and add `@ObservedChild` so parent SwiftUI `View`, `TabContent`, `ToolbarContent`, and `ViewModifier` bodies observe updates to a v2 `NativeChild`'s props and children.
