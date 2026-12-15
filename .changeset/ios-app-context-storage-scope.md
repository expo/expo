---
'expo-modules-core': patch
---

[iOS] Add a scoped storage configuration to `AppContextConfig`, and check file paths for both file system APIs with one policy that resolves `..` and symbolic links. A custom document directory no longer makes the configuration scoped.
