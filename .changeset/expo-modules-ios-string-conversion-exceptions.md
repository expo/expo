---
'expo-modules-jsi': patch
'expo-modules-core': patch
---

[iOS] Fix a crash when a module function returns a string that the JavaScript engine can't create, for example one over its length limit. The function now throws or rejects with the engine's error message.
