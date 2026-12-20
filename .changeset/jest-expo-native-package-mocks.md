---
'jest-expo': patch
---

Load the mocks of Expo Modules API 2.0 packages from their `mocks/native` file. On iOS, `requireNative` and `requireOptionalNative` return a package object with the mocked modules, shared object classes and views. On iOS and Android, `requireNativeModule` from the code of these packages returns the same modules. Tests of packages that have this file now get working mocks, where `requireNative` threw before. For a package without this file, the error of `requireNative` tells how to add a mock. Jest's `resetMocks` option no longer removes the default implementations of these mocks, or the host components of views that a test reads for the first time.
