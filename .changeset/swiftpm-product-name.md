---
'@expo/cli': patch
---

[iOS] Pass the app target to React Native's `setup-apple-spm.js` with `--product-name`, so Swift Package Manager setup no longer fails with "multiple application targets" in projects that have another application target, such as an App Clip.
