---
'@expo/package-manager': patch
---

Save versioned packages to `devDependencies` when npm gets `-D` or `--save-dev`, as in `npx expo install typescript -- -D`. A versioned package that is already in the other list moves, as with npm.
