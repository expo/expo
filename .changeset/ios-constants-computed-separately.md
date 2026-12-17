---
'expo-modules-core': patch
---

[iOS] Add `computesConstantsSeparately` to `EXConstantsInterface`. It tells whether the provider computes each constant separately in `constant(forKey:)`, so a caller that needs several constants knows when to read them once with `constants()` instead.
