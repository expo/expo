---
'expo-modules-core': patch
'@expo/ui': patch
---

[iOS] Give a `Host` with `matchContents` its size when it's mounted outside a window, such as in a `Form` row that isn't shown yet, so the row doesn't slide in and grow when it first appears during an animation.
