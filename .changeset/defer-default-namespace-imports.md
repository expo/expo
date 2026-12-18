---
"@expo/metro-config": patch
"@expo/cli": patch
---

Defer default and namespace imports until they're first used when `inlineRequires` is enabled with live bindings. Previously, only named imports were inlined, and modules imported with a default or namespace import were always evaluated with the importing module. Wildcard imports of CommonJS modules now forward to the module's exports instead of copying them, so they don't invoke getters and see later changes to the exports.
