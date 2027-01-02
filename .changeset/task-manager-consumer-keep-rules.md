---
"expo-task-manager": patch
---

[Android] Keep task consumer class names and constructors in R8 consumer rules, so consumers outside a kept package (such as `expo-location/next`) are not renamed or stripped in release builds.
