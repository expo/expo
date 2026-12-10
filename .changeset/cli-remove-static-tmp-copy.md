---
'@expo/cli': patch
---

Fix web error overlay bundling in standalone projects by resolving the error overlay entry point directly instead of copying it into `.expo/static-tmp`.
