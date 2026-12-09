---
'expo-localization': patch
---

[Android] Fix `measurementSystem` returning `metric` instead of `uk` for a `GB` locale on Android 7 to 8.1. The `measurementSystem` and `temperatureUnit` fallbacks now use the country of each locale, not the MIUI region.
