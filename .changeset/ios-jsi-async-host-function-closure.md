---
'expo-modules-jsi': major
'expo-modules-core': patch
---

[iOS] `JavaScriptRuntime.createAsyncFunction` and the async `JavaScriptObject.setProperty(_:function:)` take a `JavaScriptRuntime.AsyncHostFunctionClosure`. It gets the runtime of the call, and so does the `AsyncFunctionBody` that it returns, so neither needs to capture the runtime. `AsyncFunctionClosure` and `VoidFunctionClosure` are removed: for a function that returns nothing, use a `HostFunctionClosure` that doesn't write its result slot, which returns `undefined`.
