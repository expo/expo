---
'@expo/metro-file-map': patch
---

Fix resolving a package's `exports` subpaths when the package is linked through a symlink to another symlink, as with Bun's isolated linker and `globalStore = true`, which failed with "Unable to resolve" after warnings of an invalid `package.json` configuration.
