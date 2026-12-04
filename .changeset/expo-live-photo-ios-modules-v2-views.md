---
'expo-live-photo': patch
---

[iOS] Migrate `LivePhotoView` to the views of Expo Modules v2. A view that mounts with a `source` now loads the Live Photo once, so it calls each load event once. A `source` that changes to `null` now clears the Live Photo.
