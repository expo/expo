---
'expo-router': major
---

[Android] `SplitView` now requires `react-native-screens` 5.0.0-beta.2 or later and throws an error when it renders with an older version. Before, it rendered the child route in a `Slot`. Install `react-native-screens` 5 and rebuild your native app.
