---
'expo-image': patch
---

Register the Expo Observe integration with `expo-observe-interface`. `expo-observe` starts it when `Observe.configure` enables `integrations['expo-image']`. The config keys and the `expo-image.oversized` event do not change. The integration needs an `expo-observe` version that supports integrations from other packages; with an earlier version, a development build prints a warning when `Observe.configure` enables it.
