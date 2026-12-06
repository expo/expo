---
'expo-modules-jsi': patch
---

[iOS] Fix the Swift Package Manager `Build ExpoModulesJSI` build phase embedding `ExpoModulesJSI.framework` inside a framework target, which the App Store rejects. The phase now embeds the framework only in app targets.
