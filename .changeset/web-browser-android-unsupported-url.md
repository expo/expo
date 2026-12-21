---
"expo-web-browser": patch
---

[Android] Fix a crash in `openBrowserAsync` when the preferred browser cannot open the URL, for example the app's own scheme. These URLs open in the app that handles them again, as before 58.1.0.
