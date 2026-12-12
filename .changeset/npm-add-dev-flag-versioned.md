---
'@expo/package-manager': patch
---

Save versioned packages to `devDependencies` when npm gets `-D` or `--save-dev`, as in `npx expo install typescript -- -D`. As with npm, `-D` moves a versioned package out of `dependencies`, and a package already in `devDependencies` stays there when it is installed again without a flag.
