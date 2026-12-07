---
'expo-modules-jsi': patch
---

[iOS] Fix a crash when the `then` getter of an object throws in `isThenable()`, in `JavaScriptPromise`, or when an async callback returns the object. Creating a `JavaScriptPromise` now throws when a `Promise` polyfill doesn't call its executor right away.
