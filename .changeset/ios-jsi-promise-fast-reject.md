---
'expo-modules-jsi': patch
---

[iOS] Make promise rejections from native code faster. A rejection with the error of a failed JavaScript call now gives JavaScript the original error instead of its description.
