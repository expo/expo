---
"@expo/cli": patch
"@expo/config-plugins": patch
"@expo/config-types": patch
"create-expo": patch
"create-expo-nightly": patch
"expo-brownfield": patch
"expo-build-properties": patch
"expo-modules-autolinking": patch
"expo-template-blank": patch
"expo-template-blank-typescript": patch
"expo-template-default": patch
"expo-template-tabs": patch
---

[iOS] Require `ios.useCocoaPods: false` to enable Swift Package Manager so only new projects created with `create-expo-app` use it by default, while existing projects keep CocoaPods until they opt in.
