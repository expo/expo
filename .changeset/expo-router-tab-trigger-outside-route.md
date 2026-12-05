---
'expo-router': patch
---

Fix headless `Tabs` throwing "must point to a route within the tabs layout" for a `TabTrigger` whose href another group also answers, when a route outside the tabs is pushed.
