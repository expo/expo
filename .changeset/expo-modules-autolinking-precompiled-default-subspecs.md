---
'expo-modules-autolinking': patch
---

[iOS] Fix `pod install` with precompiled modules for a pod that has a default subspec, such as `expo-dev-menu`. It failed with "Unable to find a specification named `expo-dev-menu/Main`".
