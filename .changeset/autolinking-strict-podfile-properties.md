---
'expo-modules-autolinking': patch
---

[iOS] Add a `--strict-podfile-properties` option that stops the `resolve` and `generate-modules-provider` commands with an error when `ios/Podfile.properties.json` is not valid JSON or not a JSON object, or when its `apple.extraPods` value is not a string that holds a JSON array.
