---
'expo': patch
---

[iOS] The Expo SwiftPM plugin no longer links a module precompiled when it reaches a falling-back module only through a source-only module. The module now builds from source against the binary of that falling-back module.
