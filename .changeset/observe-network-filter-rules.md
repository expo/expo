---
'expo-observe': minor
---

Add include and exclude rules to `networkTraces.filter`, and the `failed`, `slowerThanMs` and `not` fields to `NetworkRequestFilter`. A matching exclude rule always wins. The object form of `filter` keeps its meaning and accepts the new fields.
