---
'expo-location': patch
---

[next][iOS] Make the Android-only `ensureBackgroundSessionStarted` and `stopBackgroundSession` do nothing on iOS. The other Android-only functions of `expo-location/next` now throw `UnavailabilityError` instead of a `TypeError`: `getBackgroundSessionStatus`, `setLocationProvider`, the `LocationProvider` functions, `getSelectedLocationProviderName` and `LocationUpdatesHandle.status`.
