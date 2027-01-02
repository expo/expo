---
'expo-tracking-transparency': patch
---

[iOS] Read the tracking permission off the main thread in `getPermissionsAsync`, so a slow answer from the system no longer freezes the app.
