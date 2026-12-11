---
'expo-modules-jsi': patch
---

[iOS] Fix a crash that can occur when an async function throws an error on another thread and the runtime is destroyed soon after the promise is rejected.
