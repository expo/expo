---
'expo-modules-autolinking': patch
---

Read `package.json` and other files as UTF-8 when integrating precompiled modules on iOS, so `pod install` no longer skips a module whose `package.json` has non-ASCII text when the shell sets no UTF-8 locale.
