---
'@expo/metro-config': major
---

Use Metro 0.88's package resolution defaults. `resolver.unstable_resolveExportsFromPackageRoot` and `resolver.unstable_applyBrowserSpecAfterExports` are no longer set to `false`, so an import of a package subpath, such as `swr/infinite`, reads `"exports"` from the package's root `package.json` even when the subpath has a `package.json` of its own, and an object-valued `"browser"` or `"react-native"` field redirects the file that `"exports"` resolves to, not the requested subpath. On native, this moves `react-dom/server`, `msw/native` (msw 2) and `nanoid/async` (nanoid 3) to builds that need Node.js. To keep the previous resolution, set both options to `false` in `metro.config.js`.
