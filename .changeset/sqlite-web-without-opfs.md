---
"expo-sqlite": patch
---

[Web] Keep `:memory:` databases working when OPFS is unavailable (for example in Firefox private windows), instead of failing at start-up. Opening a file database there throws a clear error.
