---
'expo-file-system': patch
---

Fix `new File()`, `new Directory()` and `Paths.document` throwing `this.validatePath is not a function` on web. They now log the "not supported on web" warning like the rest of the web module, so a file created at the top of a root layout no longer breaks `expo export` or the eager bundle of an iOS or Android build when `web.output` is `server` or `static`.
