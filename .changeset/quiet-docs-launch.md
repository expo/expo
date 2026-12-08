---
'expo-router': patch
---

Fix native deep links to external redirects so the app opens the destination once and shows the index route on launch. A running app keeps its current screen and Back history. On native, the router skips `redirectSystemPath` when a config redirect resolves to an external destination.
