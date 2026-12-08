---
'@expo/metro-config': patch
---

Fix async imports inside web workers for web exports that use legacy chunking. The file of a web worker includes the modules that the worker imports asynchronously.
