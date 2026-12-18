---
'expo-modules-autolinking': patch
---

[iOS] Fix the `@ExpoModule` classes of every package missing from the modules provider when the project is in a directory under `/tmp` or `/var` on macOS, such as the working directory of `eas build --local`. The app then failed on launch with `Cannot find native module`.
