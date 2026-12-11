---
'expo-modules-jsi': patch
---

[iOS] Drain an autorelease pool when a native state is released by the garbage collector. Before, objects autoreleased during that release were never freed, so shared objects such as expo-video's players leaked.
