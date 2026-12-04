---
'expo': patch
---

[iOS] Fix the `_dav1d_get_cpu_flags_arm` link error when the Expo SwiftPM plugin builds `expo-image` from source. The plugin now applies the `manifestPatches` from a module's `spm.config.json` to local copies of those packages.
