---
'expo-modules-jsi': major
'expo-modules-core': major
'expo-modules-test-core': patch
'expo': patch
---

[iOS] Schedule work on the JavaScript thread without Objective-C blocks, which makes scheduled events and calls faster. A host that creates its own runtime passes the new task dispatch function to `AppContext.setRuntime(_:scheduler:dispatchTask:)` or `JavaScriptRuntime.init(unsafePointer:scheduler:dispatchTask:)`, which replace the variants with a `dispatch` argument.
