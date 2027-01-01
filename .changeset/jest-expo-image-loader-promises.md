---
'jest-expo': patch
---

Fix a crash in tests that call `Image.getSize`. The mock of the native `ImageLoader` module now returns promises, like React Native. `Image.getSizeWithHeaders`, `Image.prefetch` and `Image.queryCache` now also resolve in tests.
