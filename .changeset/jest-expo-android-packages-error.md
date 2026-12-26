---
'jest-expo': patch
---

[Android] Correct the error of `requireNative` in Jest. It said that only iOS has `expo.packages`, but only the mocks of jest-expo are limited to iOS.
