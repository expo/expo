---
'expo-modules-core': patch
---

[iOS][Internal] Fix a use-after-free crash in native unit tests when the release of an unregistered module's JavaScript object drops the last reference to a `TestAppContext`.
