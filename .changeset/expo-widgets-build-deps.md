---
"expo-widgets": patch
---

[iOS] Fix the "Build ExpoWidgets Bundle" build phase failing with `ERR_MODULE_NOT_FOUND` when your package manager doesn't hoist packages, such as npm with `install-strategy=nested` or pnpm without `node-linker=hoisted`.
