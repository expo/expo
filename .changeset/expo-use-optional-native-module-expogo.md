---
'expo': patch
---

Use `requireOptionalNativeModule('ExpoGo')` instead of throwing and catching `requireNativeModule('ExpoGo')` when checking whether the app is running in Expo Go.
