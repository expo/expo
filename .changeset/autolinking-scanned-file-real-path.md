---
'expo-modules-autolinking': patch
---

[iOS] Link `@ExpoModule`, `@SharedObject` and `@ExpoView` classes whose source file is a symlink to a file outside the package, and warn about an `@ExpoModule` class that is outside every scanned package.
