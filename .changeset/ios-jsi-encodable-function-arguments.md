---
'expo-modules-jsi': major
---

[iOS] `JavaScriptFunction.call(arguments:)`, the other variadic APIs and `JavaScriptArray.set(value:at:)` now take `JavaScriptEncodable` values instead of `JavaScriptRepresentable` values, and they are isolated to `JavaScriptActor`. Pass a non-copyable value in a `JavaScriptValuesBuffer` instead of its `ref()`. An `Int64` argument is now a `bigint`, and an unsafe integer throws.
