---
'expo': patch
---

Strip dev-only `async-require/errors` and `utils/getDevServer.native` helpers from production bundles by moving their imports into existing non-production branches.
