---
'expo-notifications': patch
---

[iOS] Breaking change: `Notification.date` is now in milliseconds since the Unix epoch, as on Android. It was in seconds. If your app multiplies this value by 1000 on iOS, remove that conversion.
