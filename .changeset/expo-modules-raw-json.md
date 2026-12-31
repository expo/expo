---
'expo-modules-jsi': patch
'expo-modules-core': patch
---

[iOS] Add `JavaScriptValue.fromJSON(_:in:)` (backed by JSI's native UTF-8 JSON parser) and `RawJSON` in `ExpoModulesCore` so native modules can pass pre-serialized JSON payloads to JavaScript as parsed values without referencing `ExpoModulesJSI` types directly.
