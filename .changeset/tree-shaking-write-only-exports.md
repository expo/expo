---
"@expo/metro-config": patch
---

Keep exported bindings that are only assigned during tree shaking, instead of removing their declaration and leaving a write to an undeclared name in the bundle.
