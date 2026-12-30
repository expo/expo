---
'@expo/metro-config': patch
---

Fix tree shaking and `optimize` failing with "Missing AST", or affecting other bundles, when Metro serializes a bundle more than once or shares transform results between bundles (`transformer.unstable_shareTransformResults`).
