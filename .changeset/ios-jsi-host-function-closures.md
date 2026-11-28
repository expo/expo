---
'expo-modules-jsi': major
---

[iOS] `JavaScriptRuntime.createFunction`, `JavaScriptObject.setProperty(_:function:)` and `JavaScriptRuntime.createClass` take a `JavaScriptRuntime.HostFunctionClosure` for a synchronous function. The closure gets `this`, the arguments, the result slot and the runtime of the call, so it doesn't need to capture the runtime. `SyncFunctionClosure` and `UnownedThisSyncFunctionClosure` are removed. Write the result into the slot instead of returning it, for example `{ this, arguments, result, runtime in result.emplace(JavaScriptValue(runtime, 42)) }`. A class constructor that writes nothing makes `new` return the new instance. `VoidFunctionClosure` doesn't change.
