---
'expo-modules-core': patch
---

[iOS] Fixed `ExpoReactNativeFactory` and its React host never being released, because `ExpoReactDelegate` kept a strong reference to the factory.
