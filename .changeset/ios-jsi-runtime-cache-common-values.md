---
'expo-modules-jsi': patch
---

[iOS] Speed up the free-form decoding of empty objects, `Set` and `Map`, and the `then` lookups of promises, by caching the constructors and property names they use in each runtime.
