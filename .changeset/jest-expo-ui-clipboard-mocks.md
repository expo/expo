---
'jest-expo': patch
---

Remove the hand-written mock of the `ExpoUI` module and the views of `@expo/ui`, which now has its own mocks in `mocks/native`. `requireNativeModule('ExpoUI')` now returns the module only in the code of `@expo/ui`. Other code gets it from `requireOptionalNative('@expo/ui')` on iOS. Like native, `requireOptionalNative('@expo/ui')` now returns `null` on Android.
