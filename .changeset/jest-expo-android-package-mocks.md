---
'jest-expo': patch
---

[Android] Return the modules from the `mocks/native` file of a package from `requireNative` and `requireOptionalNative`. They found no package on Android, although the app has it. Like in an app, the package object has only modules, and only packages whose Android modules use the Expo Modules API 2.0 have one.
