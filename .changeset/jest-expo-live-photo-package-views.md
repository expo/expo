---
'jest-expo': patch
---

Mock the views that `expo-live-photo` reads from its package object (`expo.packages['expo-live-photo']`), and remove the mocks of the `ExpoLivePhoto` module, which no longer exists.
