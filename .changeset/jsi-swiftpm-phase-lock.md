---
'expo-modules-jsi': patch
---

The Swift Package Manager build phase that builds ExpoModulesJSI now takes a lock, so two targets that build in the same build folder at the same time do not overwrite each other's output. The system releases the lock when a build stops, so a build that was killed does not block the next build.
