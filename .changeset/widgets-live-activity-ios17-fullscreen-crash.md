---
'expo-widgets': patch
---

[iOS] Fix a crash of the widget extension on iOS 17 when it renders a Live Activity. On iOS 17 and earlier, `isActivityFullscreen` is now always `false`.
