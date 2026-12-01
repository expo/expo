---
'babel-preset-expo': patch
'@expo/metro-config': patch
'@expo/cli': patch
---

Re-inline the Expo config in web bundles when it changes between exports that reuse Metro's cache.
