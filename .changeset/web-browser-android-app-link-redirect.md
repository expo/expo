---
"expo-web-browser": patch
---

[Android] Fix `openAuthSessionAsync` not resolving when the page redirects to one of the app's App Links, by pinning the Custom Tab to a browser only when the start URL is itself handled by the app.
