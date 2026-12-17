---
'expo-location': patch
---

[web] Add a web stub for `NativeLocationModuleNext` so importing `expo-location/next` does not crash at module evaluation time and throws `UnavailabilityError` when APIs are called.
