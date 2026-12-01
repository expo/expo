---
'expo-modules-core': minor
---

[iOS] Add `@JS` properties to the UIKit views of the Expo Modules API 2.0, which JavaScript reads and writes synchronously on the JavaScript thread, for example `ref.current.position`. The macro isolates such a property to `@JavaScriptActor`.
