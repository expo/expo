---
'expo-modules-jsi': patch
---

[iOS] Release live `JavaScriptError` JSI handles during runtime teardown and wrap caught `CppError` instances into tracked `JavaScriptError` values so errors retained past runtime deinit no longer crash.
