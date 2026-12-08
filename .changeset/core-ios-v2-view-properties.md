---
'expo-modules-core': minor
---

[iOS] Add `@JS` properties to the UIKit views of the Expo Modules API 2.0, which JavaScript reads and writes synchronously on the JavaScript thread, for example `ref.current.position`. The view and JavaScript share a `nonisolated` stored property, such as `@JS nonisolated var position = 0.0`, through a mutex, and the macro isolates a computed property to `@JavaScriptActor`.
