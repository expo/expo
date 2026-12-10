---
'expo-localization': patch
---

[Android] Fix the measurement system being `metric` instead of `uk` for a `GB` locale on Android 7 to 8.1. The measurement system and temperature unit fallbacks now use the country of the locale, not the MIUI region.
