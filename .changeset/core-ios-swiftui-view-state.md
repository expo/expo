---
'expo-modules-core': minor
---

[iOS] Add `ViewState<Props>` and the two-parameter `@ExpoView<Props, State>` macro declaration for SwiftUI views of Expo Modules API 2.0, update `expo-modules-macros` to `0.47.0`, register stateful SwiftUI views in `NativeViewRegistry`, resolve `ViewState` from host instances (`__nativeTag`) in `SharedObject.native(from:in:as:)` and `SharedObject.reference(from:in:as:)`, and decorate view members from the state class chain.
