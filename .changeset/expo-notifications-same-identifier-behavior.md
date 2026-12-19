---
'expo-notifications': patch
---

Fix notifications with the same identifier that arrive within 3 seconds of each other getting the behavior that the notification handler returned for the other notification.
