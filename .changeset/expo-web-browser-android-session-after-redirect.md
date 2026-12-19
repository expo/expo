---
'expo-web-browser': patch
---

[Android] Fix `openAuthSessionAsync` throwing "WebBrowser is already open" when the app starts a new auth session right after the redirect of the previous session.
