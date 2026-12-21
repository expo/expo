---
'expo-location': patch
---

[next] Make `useNotificationPermissions` return a denied response on platforms other than Android instead of rejecting with `UnavailabilityError` on mount.
