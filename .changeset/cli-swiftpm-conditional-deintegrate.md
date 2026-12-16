---
"@expo/cli": patch
---

Only pass `--deintegrate` to React Native's `setup-apple-spm.js` when CocoaPods is integrated, and remove unused template `[CP]` build phases so fresh Swift Package Manager prebuilds succeed without `pod` on `PATH`.
