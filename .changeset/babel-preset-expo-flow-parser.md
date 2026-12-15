---
'babel-preset-expo': patch
---

Parse Flow files with `flow-parser` instead of `hermes-parser`, which adds support for newer Flow syntax, such as variance modifiers on mapped types, when Babel runs outside Metro (for example, in Jest).
