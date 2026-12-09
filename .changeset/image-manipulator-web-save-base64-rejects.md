---
'expo-image-manipulator': patch
---

[Web] Fix `saveAsync({ base64: true })` never settling when the base64 conversion fails, for example when `FileReader` is unavailable in Safari's Lockdown Mode. It now rejects with the error.
