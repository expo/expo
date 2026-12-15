---
"install-expo-modules": patch
---

[Android] Fix the Gradle build failing with "It is too late to call `finalizeDsl`" by applying the `expo-root-project` plugin before the React Native root project plugin.
