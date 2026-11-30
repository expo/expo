---
'@expo/metro-config': patch
---

Fix the Noxcturnal inline-requires transform failing with overlapping edits when a kept `var` declarator reads an inlined `require` alias, whether the alias is declared in the same declaration (for example `var r = require('./a'), x = r.x;`) or in another one.
