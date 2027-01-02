---
'expo-notifications': patch
---

Fix the notification handler getting 2 `handleError` calls when it answers after the 3-second timeout. The timeout now also goes to the handler that received the notification, not to a handler that the app set with `setNotificationHandler` after the notification arrived.
