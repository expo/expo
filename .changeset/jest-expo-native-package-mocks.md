---
"jest-expo": patch
---

Load the mocks of Expo Modules API 2.0 packages from their `mocks/native` file. On iOS, `requireNative` and `requireOptionalNative` return a package object with the mocked modules, shared object classes and views, and `requireNativeModule` returns the same modules on iOS and Android. Tests of packages that have this file now get working mocks, where `requireNative` threw before. Jest's `resetMocks` option no longer removes the default implementations of these mocks, or the host components of views that a test reads for the first time.
