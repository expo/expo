---
"@expo/metro-config": patch
---

Keep unused exported variables when tree shaking if the module still assigns to them. Before, `export let foo` was removed while `foo = 1` stayed, which threw a `ReferenceError` at runtime.
