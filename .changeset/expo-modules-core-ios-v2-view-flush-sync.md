---
'expo-modules-core': minor
---

[iOS] Add `ExpoNativeView.withSynchronousEvents(_:)` for views of Expo Modules v2. The events that a view dispatches in it are synchronous: React Native handles them and mounts the updates of their handlers before the current frame is displayed. It's experimental, because it's built on React Native's `experimental_flushSync`.
