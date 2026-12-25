---
'expo-router': patch
---

Fix a tab screen mounting twice when the tab is opened while `router.prefetch()` is still preparing a tab.
