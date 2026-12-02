---
'@expo/cli': patch
'@expo/router-server': patch
---

Scope React Server Functions to exports registered as `"use server"` and record them in the action manifest. Calls to other exports are rejected and filtered.
