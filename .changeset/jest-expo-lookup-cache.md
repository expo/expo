---
"jest-expo": patch
---

Cache whether a stack frame file calls `requireNativeModule(name)` during native module mock lookup, so repeated lookups in one test file no longer reread every frame file.
