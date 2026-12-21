---
'expo-modules-autolinking': patch
---

[iOS] Fix `pod install` failing with `Unable to find a specification named expo-dev-menu/Main` when precompiled modules are on. A precompiled pod drops its subspecs, and now also the default subspecs that name them. It keeps the dependencies those subspecs declare.
