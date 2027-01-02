---
'expo-screen-orientation': patch
---

Fix `subscription.remove()` of `addOrientationChangeListener` keeping a reference to the removed subscription. `removeOrientationChangeListeners` no longer removes it a second time.
