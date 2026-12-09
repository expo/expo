---
'@expo/metro-config': patch
---

`getDefaultConfig` includes Metro's default `serializer.getRunModuleStatement` again. It calls `__r` with `transformer.globalPrefix`, as the `require` polyfill of React Native 0.89's Metro defines it.
