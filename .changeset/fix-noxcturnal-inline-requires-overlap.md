---
'@expo/metro-config': patch
---

Fix the Noxcturnal inline-requires transform failing with overlapping edits when a `var` declaration also declares a binding that reads an inlined `require` alias (for example `var r = require('./a'), x = r.x;`).
