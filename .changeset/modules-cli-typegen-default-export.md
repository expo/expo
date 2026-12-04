---
'expo-modules-cli': patch
---

`typegen` now exports the native package from the generated file. The default export is `requireOptionalNative<NativePackage>('<name>')`, with the `name` from the package's `package.json`.
