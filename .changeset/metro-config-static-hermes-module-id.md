---
"@expo/metro-config": patch
---

Fix `hermesc` rejecting bundles built with the `unstable_staticHermesOptimizedRequire` custom transform option. The serializer now writes each module's ID into its Static Hermes module factory.
