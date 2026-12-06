---
'expo-modules-jsi': patch
---

[iOS] Add `JavaScriptRuntime.eval(label:contentsOf:)` to evaluate JavaScript source or Hermes bytecode from a file. The runtime maps the file into memory, so it does not copy the bytecode.
