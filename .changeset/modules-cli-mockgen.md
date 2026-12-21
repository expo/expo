---
'expo-modules-cli': patch
---

Add the `expo-modules mockgen` command, which generates the Jest mocks of the native API of an Expo module for jest-expo. `typegen` and `mockgen` leave out the properties and functions with a JS name that starts with `__`, because such a name is private to the package.
