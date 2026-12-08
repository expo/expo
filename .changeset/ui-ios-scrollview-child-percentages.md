---
'@expo/ui': patch
---

[iOS] Fix a percentage `width` on a child of the universal `ScrollView`. The child now resolves the percentage against the scroll view on the cross axis, as on Android.
