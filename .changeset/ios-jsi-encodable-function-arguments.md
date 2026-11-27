---
'expo-modules-jsi': major
---

[iOS] Encode the arguments of `JavaScriptFunction.call(arguments:)`, `call(this:arguments:)`, `callAsConstructor(_:)`, `JavaScriptObject.callFunction(_:arguments:)`, `JavaScriptValuesBuffer.allocate(in:with:)`, `JavaScriptArray(_:items:)` and `JavaScriptArray.set(value:at:)` with `JavaScriptEncodable` instead of `JavaScriptRepresentable`, straight into the argument slots. These functions are now isolated to `JavaScriptActor`, and `allocate(in:with:)` and `JavaScriptArray(_:items:)` now throw. An `Int64` or `UInt64` argument becomes a `bigint` instead of a `number`, and an `Int` outside the safe-integer range throws. To pass a `JavaScriptValue` or another non-copyable value, put it in a `JavaScriptValuesBuffer` instead of passing its `ref()`.
