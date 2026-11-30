---
'expo-modules-core': minor
---

[iOS] Add view functions to the UIKit views of the Expo Modules API 2.0. JavaScript calls a `@JS` function of an `@ExpoView` class on the ref of the view, for example `ref.current.play()`, and gets a promise. The function runs on the main actor, and the ref keeps the methods of the host instance, such as `measure` and `focus`. A `@JS` function can also take a view as a `NativeViewReference` argument, which JavaScript passes as the value of the view's ref.
