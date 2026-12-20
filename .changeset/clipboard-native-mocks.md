---
'expo-clipboard': patch
---

Add Jest mocks of the native module and the `ClipboardPasteButton` view, generated from the Swift sources with `expo-modules mockgen`. jest-expo loads them from `mocks/native`. On iOS, `requireNative('expo-clipboard')` now has the module and the view, and the module is the same object that `requireNativeModule('ExpoClipboard')` returns. In the mocks, `getUrlAsync` and `getImageAsync` resolve with `null` instead of `''` and `{}`.
