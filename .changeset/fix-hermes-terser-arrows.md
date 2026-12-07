---
'@expo/metro-config': patch
---

Override and default-disable Terser's `compress.arrows` when minifying Hermes bundles to prevent Hermes workarounds from being transformed away.
