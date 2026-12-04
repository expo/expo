---
'@expo/cli': patch
'@expo/metro-config': patch
'@expo/router-server': patch
---

Scope React Server Function middleware in the dev-server to React Server `"use server"` target functions or files. Other RSC requests are now rejected.
