---
'create-expo-module': patch
---

Create native modules with the Expo Modules API 2.0 by default. The new templates require Expo SDK 59 or later. Pass `--modules-api v1` to use the Module DSL. Local modules in projects with Expo SDK 58 or earlier keep using the Module DSL. The CLI also uses the Module DSL for `SwiftUIView` on Apple platforms and for `ViewEvent`, `ComposeView`, and `ComposeModifier` on Android.
