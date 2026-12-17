---
'expo-location': patch
---

[next][iOS] Make the Android-only `ensureBackgroundSessionStarted`, `stopBackgroundSession` and `setLocationProvider` do nothing on iOS. The other Android-only functions of `expo-location/next` now throw `UnavailabilityError` instead of a `TypeError`: `getBackgroundSessionStatus`, the `LocationProvider` functions, `getSelectedLocationProviderName` and `LocationUpdatesHandle.status`.
