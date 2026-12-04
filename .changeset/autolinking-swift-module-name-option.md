---
'expo-modules-autolinking': minor
---

Add a repeatable `--swift-module-name <podName>=<targetName>` option to `generate-modules-provider`, so the modules provider imports and qualifies the classes of a pod that builds as a SwiftPM target not named after the pod.
