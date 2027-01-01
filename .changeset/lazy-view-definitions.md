---
'expo-modules-core': patch
'@expo/ui': patch
---

Build view definitions on first use instead of at app launch. On Android, Jetpack Compose views declared with `View<Props>(name) { ... }` are built when React first creates the view or asks for its config. On iOS, a `LazyViewDefinition` is built the same way. `@expo/ui` uses this for its views on both platforms, so `ExpoUIModule` no longer builds most of its view definitions during startup.

On Android, the `block` of `View<Props>(name) { ... }` and `ExpoUIView<Props>(name) { ... }` is now `crossinline`, so it can't use a non-local `return`. On iOS, `ExpoUIView` now returns a `LazyViewDefinition`.
