---
'create-expo-module': patch
---

Create native modules with the Expo Modules API 2.0 by default. Pass `--modules-api v1` to use the Module DSL. Local modules in projects with Expo SDK 57 or earlier keep using the Module DSL. The native code of a platform keeps using the Module DSL when the Expo Modules API 2.0 doesn't support a selected feature on that platform yet: `SwiftUIView` on Apple platforms, and `ViewEvent`, `ComposeView` and `ComposeModifier` on Android.
