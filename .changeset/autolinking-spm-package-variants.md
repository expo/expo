---
'expo-modules-autolinking': patch
---

[iOS] Add the `autolinkWhen` condition and the `variants` of each SPM package to the prebuilt metadata. The `autolinkWhen` of an SPM package also accepts `equals`, which links the package only when the Podfile property has that value. An SPM package entry that the prebuilt metadata cannot read, and two entries that declare one Swift package, are now listed in the `spmPackageProblems` of their product, in place of a warning.
