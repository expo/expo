---
'@expo/metro-config': patch
---

Fix numeric literals such as `1e400` (Infinity) becoming `null` in graph-optimized bundles when React Compiler is enabled.
