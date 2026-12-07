---
'expo-modules-jsi': patch
---

[iOS] Fix host object setters and synchronous host functions that moved the assigned value or `this` out of the value that the JavaScript engine owns. They now copy it.
