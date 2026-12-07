---
'@expo/ui': patch
---

[Android] Fix the universal `BottomSheet` opening partially expanded when `snapPoints` is omitted. The sheet now opens at its content height, as on iOS.
