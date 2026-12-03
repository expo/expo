---
'jest-expo': patch
---

Initialize `globalThis.expo.packages` before registering the `@expo/ui` package mock so the preset does not throw when used with an older `expo-modules-core`.
