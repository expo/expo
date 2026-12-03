---
'expo-widgets': patch
---

[iOS] Evaluate widget and Live Activity layouts with Hermes instead of JavaScriptCore. The widget extension loads the widget runtime from Hermes bytecode, and the build fails when the Hermes compiler cannot make that bytecode.
