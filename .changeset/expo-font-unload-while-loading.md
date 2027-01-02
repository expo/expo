---
'expo-font': patch
---

Make `unloadAsync` reject with `ERR_UNLOAD` while the font is still loading, like `unloadAllAsync`. Before, on web, the font stayed marked as loaded without its `@font-face` rule.
