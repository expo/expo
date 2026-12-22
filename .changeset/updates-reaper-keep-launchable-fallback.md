---
"expo-updates": patch
---

Keep an update that can still launch as the fallback when deleting old updates. Previously, an update that failed to launch could take the last fallback slot, so after two failed updates in a row error recovery found no update to launch and crashed the app.
