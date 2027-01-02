---
"expo-sqlite": patch
---

Speed up `multiGet`, `multiSet` and `multiRemove` in `expo-sqlite/kv-store` by reading and writing keys in batches.
