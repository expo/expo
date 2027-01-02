---
'jest-expo': patch
---

Load the mocks of a local module from its own `mocks` folder. `requireNativeModule` threw `Cannot find native module` when an app tested the code of a local module, because `jest-expo` looked for the mocks only in the root of the app. The mocks in the root of the app still win.
