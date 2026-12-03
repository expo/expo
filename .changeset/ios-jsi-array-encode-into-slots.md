---
'expo-modules-jsi': patch
---

[iOS] Encode the items of `JavaScriptArray(_:items:)` and the value of `JavaScriptArray.set(value:at:)` straight into engine values. `JavaScriptArray(_:items:)` adds all items with one engine call on React Native 0.86 and later, so an array of four items is created about 2.4 times faster.
