---
'expo-dev-menu': patch
---

[Android] Fix `DevMenuFragment` recreation crash, listener leak, and window callback clobbering; fix `ShakeDetector` orientation and time-window expiry (and stop sensor when disabled); fix `ThreeFingerLongPressDetector` repeat triggers, dp scaling, and cancellation; require Ctrl/Meta for `I`/`P` shortcuts; fix `toggleMenu()` state refresh, Back handling on Components screen, `"componentSwitched"` event emission, and UI-thread dispatch + reload cleanup in `DevMenuModule`.
