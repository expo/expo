---
'expo-router': patch
---

The Expo Router config plugin rejects `origin: true`. Omit `origin`, use a URL string, or use `false` to disable the native `window.location` polyfill.
