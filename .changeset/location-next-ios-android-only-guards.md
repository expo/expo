---
'expo-location': patch
---

[next][iOS] Throw `UnavailabilityError` from the Android-only functions of `expo-location/next` instead of a `TypeError`: the background session functions, `LocationProvider`, `setLocationProvider`, `getSelectedLocationProviderName` and `LocationUpdatesHandle.status`.
