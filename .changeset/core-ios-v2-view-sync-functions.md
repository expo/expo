---
'expo-modules-core': minor
---

[iOS] Call the `nonisolated` and `@JavaScriptActor` `@JS` functions of the UIKit views of the Expo Modules API 2.0 from the JavaScript thread. A synchronous one returns its result synchronously, for example `ref.current.currentPosition()`, and an `async` one returns a promise. Neither waits for the main thread.
