---
'expo': patch
---

[iOS] The Expo SwiftPM plugin names a Swift-only module after its SwiftPM product, not its pod. The generated modules provider imports a precompiled or Swift-only module by that product name, so an app builds when the pod name and the product name differ.
