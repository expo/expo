---
'expo-module-template': patch
'create-expo-module': patch
---

[iOS] Add an `spm.config.json` that marks the module as built from source and, for SwiftUI modules, declares the dependency on `@expo/ui`, so the Expo SwiftPM plugin can build it. `create-expo-module` writes this file only for a module with Apple support, also when it adds Apple support to an existing module that has no `spm.config.json`.
